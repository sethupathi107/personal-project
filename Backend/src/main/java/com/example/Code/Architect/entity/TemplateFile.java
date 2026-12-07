package com.example.Code.Architect.entity;

import jakarta.persistence.*;

/** A file snapshot owned by a template; copied, never shared, with projects. */
@Entity
@Table(name = "template_files")
public class TemplateFile {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long templateId;

    private String filePath;
    private String fileType;

    @Column(columnDefinition = "LONGTEXT")
    private String fileContent;

    public TemplateFile() {}

    public TemplateFile(Long templateId, String filePath, String fileType, String fileContent) {
        this.templateId = templateId;
        this.filePath = filePath;
        this.fileType = fileType;
        this.fileContent = fileContent;
    }

    public Long getId() { return id; }
    public Long getTemplateId() { return templateId; }
    public String getFilePath() { return filePath; }
    public String getFileType() { return fileType; }
    public String getFileContent() { return fileContent; }
}
