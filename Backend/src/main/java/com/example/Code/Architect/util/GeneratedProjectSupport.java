package com.example.Code.Architect.util;

import com.example.Code.Architect.dto.response.GeneratedFileDTO;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic fixes for AI-generated projects: files the model tends to forget
 * (Maven Wrapper, Dockerfile) and package.json problems that break builds or
 * fail npm audit (undeclared imports, vulnerable versions).
 */
public final class GeneratedProjectSupport {

    private static final ObjectMapper JSON = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);

    // Versions that build together and passed `npm audit` with 0 findings (2026-12).
    // react-router 6.x is affected by high-severity advisories; 7.18.3+ is the fix.
    private static final Map<String, String> SAFE_VERSIONS = Map.of(
            "react-router-dom", "^7.18.7",
            "react-router", "^7.18.7",
            "axios", "^1.22.0",
            "vite", "^8.4.1",
            "@vitejs/plugin-react", "^6.3.1");

    private static final Map<String, String> DEFAULT_VERSIONS = Map.of(
            "react", "^18.3.1",
            "react-dom", "^18.3.1");

    private static final Set<String> NODE_BUILTINS = Set.of(
            "fs", "path", "url", "os", "crypto", "http", "https", "util", "events", "stream", "child_process");

    private static final Pattern IMPORT = Pattern.compile(
            "(?:\\bfrom\\s*|\\bimport\\s*\\(?\\s*)[\"']([^\"'\\n]+)[\"']");

    public static final List<String> RESOLVE_SUFFIXES = List.of(
            "", ".jsx", ".js", ".tsx", ".ts", "/index.jsx", "/index.js", "/index.tsx", "/index.ts");

    private GeneratedProjectSupport() {
    }

    public static boolean isExecutable(String path) {
        return path.equals("mvnw") || path.endsWith("/mvnw");
    }

    /** Maven Wrapper (and a Render-ready Dockerfile) for every Spring Boot pom.xml that lacks them. */
    public static List<GeneratedFileDTO> missingBackendFiles(Map<String, String> files) {
        List<GeneratedFileDTO> added = new ArrayList<>();
        for (Map.Entry<String, String> file : files.entrySet()) {
            String path = file.getKey();
            if (!(path.equals("pom.xml") || path.endsWith("/pom.xml"))
                    || file.getValue() == null || !file.getValue().contains("spring-boot")) {
                continue;
            }
            String dir = path.substring(0, path.length() - "pom.xml".length());
            addIfMissing(files, added, dir + "mvnw", resource("mvnw"), "sh");
            addIfMissing(files, added, dir + "mvnw.cmd", resource("mvnw.cmd"), "cmd");
            addIfMissing(files, added, dir + ".mvn/wrapper/maven-wrapper.properties",
                    resource("maven-wrapper.properties"), "properties");
            addIfMissing(files, added, dir + "Dockerfile", """
                    # Build and run with Docker (used by Render, which has no native Java runtime).
                    FROM maven:3.9-eclipse-temurin-21 AS build
                    WORKDIR /app
                    COPY . .
                    RUN mvn -q -B -DskipTests package

                    FROM eclipse-temurin:21-jre
                    WORKDIR /app
                    COPY --from=build /app/target/*.jar app.jar
                    EXPOSE 8080
                    ENTRYPOINT ["sh", "-c", "java -Dserver.port=${PORT:-8080} -jar app.jar"]
                    """, "dockerfile");
        }
        return added;
    }

    /**
     * Returns the fixed package.json content, or null when nothing changed: declares every
     * bare import used under the package's folder and lifts known vulnerable versions.
     */
    public static String fixPackageJson(String packageJsonPath, Map<String, String> files) {
        try {
            ObjectNode pkg = (ObjectNode) JSON.readTree(files.get(packageJsonPath));
            String before = JSON.writeValueAsString(pkg);
            String root = packageJsonPath.substring(0, packageJsonPath.length() - "package.json".length());
            ObjectNode deps = pkg.has("dependencies") ? (ObjectNode) pkg.get("dependencies") : pkg.putObject("dependencies");
            ObjectNode devDeps = pkg.has("devDependencies") ? (ObjectNode) pkg.get("devDependencies") : pkg.putObject("devDependencies");

            for (String name : bareImports(root, files)) {
                if (!deps.has(name) && !devDeps.has(name)) {
                    deps.put(name, DEFAULT_VERSIONS.getOrDefault(name, SAFE_VERSIONS.getOrDefault(name, "latest")));
                }
            }
            boolean usesVite = deps.has("vite") || devDeps.has("vite");
            if (usesVite && !deps.has("@vitejs/plugin-react") && !devDeps.has("@vitejs/plugin-react")
                    && (deps.has("react") || devDeps.has("react"))) {
                devDeps.put("@vitejs/plugin-react", SAFE_VERSIONS.get("@vitejs/plugin-react"));
            }
            for (ObjectNode section : List.of(deps, devDeps)) {
                SAFE_VERSIONS.forEach((name, version) -> {
                    if (section.has(name)) section.put(name, version);
                });
            }
            if (usesVite) {
                ObjectNode scripts = pkg.has("scripts") ? (ObjectNode) pkg.get("scripts") : pkg.putObject("scripts");
                if (!scripts.has("dev")) scripts.put("dev", "vite");
                if (!scripts.has("build")) scripts.put("build", "vite build");
                if (!scripts.has("preview")) scripts.put("preview", "vite preview");
            }
            String after = JSON.writeValueAsString(pkg);
            return after.equals(before) ? null : after + "\n";
        } catch (Exception ex) {
            return null; // Not valid JSON: leave it for the model's own output.
        }
    }

    /** Relative imports in JS/TS sources that point at no generated file: missing path -> importer. */
    public static Map<String, String> unresolvedImports(Map<String, String> files) {
        Map<String, String> missing = new LinkedHashMap<>();
        for (Map.Entry<String, String> file : files.entrySet()) {
            String path = file.getKey();
            if (!path.matches(".*\\.(jsx?|tsx?|mjs)$") || file.getValue() == null) continue;
            Matcher m = IMPORT.matcher(file.getValue());
            while (m.find()) {
                String spec = m.group(1);
                if (!spec.startsWith("./") && !spec.startsWith("../")) continue;
                String target = resolve(path, spec);
                if (target == null) continue;
                boolean found = RESOLVE_SUFFIXES.stream().anyMatch(s -> files.containsKey(target + s));
                if (!found) {
                    String ext = path.substring(path.lastIndexOf('.'));
                    String guess = target.matches(".*\\.[a-zA-Z]{2,4}$") ? target
                            : target + (ext.startsWith(".ts") ? ext : ".jsx".equals(ext) || isComponentName(target) ? ".jsx" : ".js");
                    missing.putIfAbsent(guess, path);
                }
            }
        }
        return missing;
    }

    private static boolean isComponentName(String path) {
        String name = path.substring(path.lastIndexOf('/') + 1);
        return !name.isEmpty() && Character.isUpperCase(name.charAt(0));
    }

    /** Resolves ./ and ../ against the importer's folder; null if it escapes the project. */
    static String resolve(String from, String spec) {
        List<String> parts = new ArrayList<>(List.of(from.split("/")));
        parts.remove(parts.size() - 1);
        for (String p : spec.split("/")) {
            if (p.equals("..")) {
                if (parts.isEmpty()) return null;
                parts.remove(parts.size() - 1);
            } else if (!p.isEmpty() && !p.equals(".")) {
                parts.add(p);
            }
        }
        return String.join("/", parts);
    }

    private static Set<String> bareImports(String root, Map<String, String> files) {
        Set<String> names = new LinkedHashSet<>();
        for (Map.Entry<String, String> file : files.entrySet()) {
            String path = file.getKey();
            if (!path.startsWith(root) || path.contains("node_modules/")
                    || !path.matches(".*\\.(jsx?|tsx?|mjs)$") || file.getValue() == null) continue;
            Matcher m = IMPORT.matcher(file.getValue());
            while (m.find()) {
                String spec = m.group(1);
                if (spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("node:")
                        || spec.contains(":") || spec.startsWith("virtual:")) continue;
                String[] seg = spec.split("/");
                String name = spec.startsWith("@") && seg.length > 1 ? seg[0] + "/" + seg[1] : seg[0];
                if (!NODE_BUILTINS.contains(name) && name.matches("[@a-z0-9][a-z0-9._/@-]*")) names.add(name);
            }
        }
        return names;
    }

    private static void addIfMissing(Map<String, String> files, List<GeneratedFileDTO> added,
                                     String path, String content, String type) {
        if (!files.containsKey(path) && content != null) {
            files.put(path, content);
            added.add(new GeneratedFileDTO(path, content, type));
        }
    }

    private static String resource(String name) {
        try {
            return new String(new ClassPathResource("generator/maven-wrapper/" + name)
                    .getContentAsByteArray(), StandardCharsets.UTF_8);
        } catch (IOException ex) {
            return null;
        }
    }
}
