package com.example.Code.Architect.service;

import com.example.Code.Architect.dto.response.ProjectResponseDTO;
import com.example.Code.Architect.entity.Project;
import com.example.Code.Architect.entity.ProjectMember;
import com.example.Code.Architect.entity.User;
import com.example.Code.Architect.repository.GeneratedFileRepository;
import com.example.Code.Architect.repository.ProjectMemberRepository;
import com.example.Code.Architect.repository.ProjectRepository;
import com.example.Code.Architect.repository.UserRepository;
import com.example.Code.Architect.security.CurrentUserProvider;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Shared Projects page and global file search. Both only see projects the caller owns or is a member of. */
@Service
public class ProjectSharingService {

    private static final int SEARCH_LIMIT = 20;

    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository memberRepository;
    private final UserRepository userRepository;
    private final GeneratedFileRepository fileRepository;
    private final CurrentUserProvider currentUserProvider;

    public ProjectSharingService(
            ProjectRepository projectRepository,
            ProjectMemberRepository memberRepository,
            UserRepository userRepository,
            GeneratedFileRepository fileRepository,
            CurrentUserProvider currentUserProvider) {
        this.projectRepository = projectRepository;
        this.memberRepository = memberRepository;
        this.userRepository = userRepository;
        this.fileRepository = fileRepository;
        this.currentUserProvider = currentUserProvider;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> shared() {
        Long me = currentUserProvider.getCurrentUserId();

        Map<Long, String> roles = new HashMap<>();
        for (Object[] row : projectRepository.findMemberRoles(me)) {
            roles.put((Long) row[0], (String) row[1]);
        }

        List<Map<String, Object>> sharedWithMe = new ArrayList<>();
        for (Project project : projectRepository.findSharedWith(me)) {
            Map<String, Object> item = projectFields(project);
            item.put("role", roles.getOrDefault(project.getId(), "VIEWER"));
            item.put("owner", userRepository.findById(project.getUserId()).map(this::person).orElse(null));
            sharedWithMe.add(item);
        }

        List<Map<String, Object>> sharedByMe = new ArrayList<>();
        for (Project project : projectRepository.findByUserIdOrderByCreatedAtDesc(me)) {
            List<ProjectMember> members = memberRepository.findByProjectIdOrderByCreatedAtAsc(project.getId());
            if (members.isEmpty()) continue;
            List<Map<String, Object>> rows = new ArrayList<>();
            for (ProjectMember member : members) {
                userRepository.findById(member.getUserId()).ifPresent(user -> {
                    Map<String, Object> row = person(user);
                    row.put("userId", user.getId());
                    row.put("role", member.getRole());
                    rows.add(row);
                });
            }
            Map<String, Object> item = projectFields(project);
            item.put("role", "OWNER");
            item.put("members", rows);
            sharedByMe.add(item);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("userId", me);
        result.put("sharedWithMe", sharedWithMe);
        result.put("sharedByMe", sharedByMe);
        return result;
    }

    /** File paths matching q, only inside readable projects. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> searchFiles(String q) {
        String term = q == null ? "" : q.trim().toLowerCase();
        if (term.length() < 2) return List.of();

        Long me = currentUserProvider.getCurrentUserId();
        Map<Long, String> names = new HashMap<>();
        projectRepository.findByUserId(me).forEach(p -> names.put(p.getId(), p.getName()));
        projectRepository.findSharedWith(me).forEach(p -> names.put(p.getId(), p.getName()));
        if (names.isEmpty()) return List.of();

        // Escape LIKE wildcards so user input is matched literally.
        String pattern = "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        List<Map<String, Object>> files = new ArrayList<>();
        for (Object[] row : fileRepository.searchPaths(new ArrayList<>(names.keySet()), pattern,
                PageRequest.of(0, SEARCH_LIMIT))) {
            Map<String, Object> file = new LinkedHashMap<>();
            file.put("fileId", row[0]);
            file.put("projectId", row[1]);
            file.put("projectName", names.get((Long) row[1]));
            file.put("filePath", row[2]);
            files.add(file);
        }
        return files;
    }

    private Map<String, Object> projectFields(Project project) {
        ProjectResponseDTO dto = ProjectResponseDTO.fromEntity(project);
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", dto.getId());
        item.put("name", dto.getName());
        item.put("description", dto.getDescription());
        item.put("status", dto.getStatus());
        item.put("githubUrl", dto.getGithubUrl());
        item.put("liveUrl", dto.getLiveUrl());
        item.put("createdAt", dto.getCreatedAt());
        return item;
    }

    private Map<String, Object> person(User user) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", user.getName());
        row.put("email", user.getEmail());
        return row;
    }
}
