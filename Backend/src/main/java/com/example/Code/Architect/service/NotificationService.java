
package com.example.Code.Architect.service;

import com.example.Code.Architect.entity.Notification;
import com.example.Code.Architect.entity.Project;
import com.example.Code.Architect.repository.NotificationRepository;
import com.example.Code.Architect.repository.ProjectRepository;
import com.example.Code.Architect.security.CurrentUserProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final ProjectRepository projectRepository;
    private final CurrentUserProvider currentUserProvider;

    public NotificationService(
            NotificationRepository notificationRepository,
            ProjectRepository projectRepository,
            CurrentUserProvider currentUserProvider) {

        this.notificationRepository = notificationRepository;
        this.projectRepository = projectRepository;
        this.currentUserProvider = currentUserProvider;
    }

    @Transactional
    public void log(
            Long projectId,
            String title,
            String message) {

        Long userId = currentUserProvider.getCurrentUserId();

        Project project = projectId == null ? null
                : projectRepository.findReadableById(projectId, userId).orElse(null);
        String projectName = project == null ? null : project.getName();

        notificationRepository.save(
                new Notification(userId, projectId, projectName, title, message));

        // A collaborator's action on a shared project is also reported to the owner.
        if (project != null && !userId.equals(project.getUserId())) {
            notificationRepository.save(
                    new Notification(project.getUserId(), projectId, projectName, title, message));
        }
    }

    /** Notifies one specific user (e.g. the invitee of a share), not the acting user. */
    @Transactional
    public void notifyUser(
            Long recipientId,
            Long projectId,
            String title,
            String message) {

        String projectName = projectId == null ? null
                : projectRepository.findById(projectId).map(Project::getName).orElse(null);

        notificationRepository.save(
                new Notification(recipientId, projectId, projectName, title, message));
    }

    @Transactional
    public void deleteForProject(Long projectId) {
        notificationRepository.deleteByProjectId(projectId);
    }

    public List<Notification> getMyNotifications() {
        Long userId = currentUserProvider.getCurrentUserId();

        return notificationRepository
                .findTop100ByUserIdOrderByCreatedAtDesc(userId);
    }

    @Transactional
    public void markAsRead(Long notificationId) {
        Long userId = currentUserProvider.getCurrentUserId();

        Notification notification = notificationRepository
                .findByIdAndUserId(notificationId, userId)
                .orElseThrow(() ->
                        new IllegalArgumentException(
                                "Notification not found"
                        )
                );

        notification.setRead(true);
    }

    @Transactional
    public void markAllAsRead() {
        Long userId = currentUserProvider.getCurrentUserId();

        List<Notification> unread =
                notificationRepository.findByUserIdAndReadFalse(userId);

        unread.forEach(item -> item.setRead(true));
    }
}
