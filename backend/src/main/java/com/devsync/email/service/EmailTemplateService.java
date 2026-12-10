package com.devsync.email.service;

import com.devsync.common.config.AppProperties;
import com.devsync.email.dto.EmailSendCommand;
import com.devsync.email.model.EmailType;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

@Service
public class EmailTemplateService {

    private final AppProperties appProperties;

    public EmailTemplateService(AppProperties appProperties) {
        this.appProperties = appProperties;
    }

    public EmailSendCommand buildVerificationEmail(String recipientEmail, String recipientName, String rawToken) {
        String actionUrl = buildTrustedUrl("/verify-email", "token=" + urlEncode(rawToken));
        int expiryHours = appProperties.getEmail().getVerificationExpiryHours();
        String safeName = escapeText(recipientName);
        String subject = "Verify your email address — ASTROCODE";

        String html = wrapHtml(
            "Verify your email address",
            "<p style=\"margin:0 0 12px;\">Hi " + safeName + ",</p>"
                + "<p style=\"margin:0 0 12px;\">Welcome to <strong>ASTROCODE</strong>! You're one step away from accessing your collaborative coding workspace.</p>"
                + "<p style=\"margin:0 0 20px;\">Please confirm your email address using the button below to activate your account. This link expires in <strong>" + expiryHours + " hours</strong> and can be used once.</p>"
                + actionButton("Verify email address", actionUrl)
                + "<p style=\"margin:20px 0 0;font-size:12px;color:#6b7280;\">If you did not create an ASTROCODE account, you can safely ignore this email — your address will not be activated without confirmation.</p>"
        );

        String text = """
            ASTROCODE — Code together. Build smarter.

            Hi %s,

            Welcome to ASTROCODE! You're one step away from accessing your collaborative coding workspace.
            Please verify your email address to activate your account (valid for %d hours, single-use):

            %s

            If you did not request registration, you can safely ignore this email.
            """.formatted(sanitizePlain(recipientName), expiryHours, actionUrl);

        return new EmailSendCommand(
            recipientEmail,
            EmailType.VERIFICATION,
            "verify-email",
            sanitizeHeader(subject),
            html,
            text,
            null
        );
    }

    public EmailSendCommand buildWelcomeEmail(String recipientEmail, String recipientName) {
        String workspaceUrl = buildTrustedUrl("/dashboard", null);
        String safeName = escapeText(recipientName);
        String subject = "Welcome to ASTROCODE";

        String html = wrapHtml(
            "Welcome to ASTROCODE",
            "<p style=\"margin:0 0 12px;\">Hi " + safeName + ",</p>"
                + "<p style=\"margin:0 0 20px;\">Your email address is verified and your ASTROCODE workspace is ready. Create a project, start a real-time coding room, or collaborate with your team.</p>"
                + actionButton("Open ASTROCODE", workspaceUrl)
        );

        String text = """
            ASTROCODE — Code together. Build smarter.

            Hi %s,

            Welcome to ASTROCODE! Your email is verified and your workspace is ready:
            %s
            """.formatted(sanitizePlain(recipientName), workspaceUrl);

        return new EmailSendCommand(
            recipientEmail,
            EmailType.WELCOME,
            "welcome",
            sanitizeHeader(subject),
            html,
            text,
            "welcome:" + recipientEmail.toLowerCase()
        );
    }

    public EmailSendCommand buildPasswordResetEmail(String recipientEmail, String recipientName, String rawToken) {
        String resetUrl = buildTrustedUrl("/reset-password", "token=" + urlEncode(rawToken));
        int expiryMinutes = appProperties.getEmail().getPasswordResetExpiryMinutes();
        String safeName = escapeText(recipientName);
        String subject = "Reset your ASTROCODE password";

        String html = wrapHtml(
            "Reset your ASTROCODE password",
            "<p style=\"margin:0 0 12px;\">Hi " + safeName + ",</p>"
                + "<p style=\"margin:0 0 20px;\">We received a request to reset the password for your ASTROCODE account. Use the secure button below within <strong>" + expiryMinutes + " minutes</strong> (single-use).</p>"
                + actionButton("Reset password", resetUrl)
                + "<p style=\"margin:20px 0 0;font-size:12px;color:#6b7280;\">If you did not request a password reset, you can ignore this message. Your current password remains unchanged.</p>"
        );

        String text = """
            ASTROCODE — Reset your password

            Hi %s,

            We received a request to reset your ASTROCODE password. This single-use link expires in %d minutes:

            %s

            If you did not request a password reset, no changes were made and you can safely ignore this email.
            """.formatted(sanitizePlain(recipientName), expiryMinutes, resetUrl);

        return new EmailSendCommand(
            recipientEmail,
            EmailType.PASSWORD_RESET,
            "password-reset",
            sanitizeHeader(subject),
            html,
            text,
            null
        );
    }

    public EmailSendCommand buildPasswordChangedEmail(String recipientEmail, String recipientName) {
        String signInUrl = buildTrustedUrl("/login", null);
        String safeName = escapeText(recipientName);
        String subject = "Your ASTROCODE password was changed";

        String html = wrapHtml(
            "Your ASTROCODE password was changed",
            "<p style=\"margin:0 0 12px;\">Hi " + safeName + ",</p>"
                + "<p style=\"margin:0 0 16px;\">This is a confirmation that the password for your ASTROCODE account was just changed. All active sessions have been signed out for your security.</p>"
                + actionButton("Sign in to ASTROCODE", signInUrl)
                + "<p style=\"margin:20px 0 0;font-size:12px;color:#6b7280;\">If you did not perform this change, reset your password immediately from the sign-in page.</p>"
        );

        String text = """
            ASTROCODE Security Notice

            Hi %s,

            Your ASTROCODE password was recently changed and previous sessions were revoked.
            Sign in at: %s
            If you did not make this change, reset your password immediately.
            """.formatted(sanitizePlain(recipientName), signInUrl);

        return new EmailSendCommand(
            recipientEmail,
            EmailType.PASSWORD_CHANGED,
            "password-changed",
            sanitizeHeader(subject),
            html,
            text,
            null
        );
    }

    public EmailSendCommand buildCollaborationInvitationEmail(
        String recipientEmail,
        String inviterName,
        String projectName,
        String requestedRole,
        String optionalMessage,
        String invitationId,
        boolean recipientRegistered
    ) {
        String safeInviter = escapeText(inviterName);
        String safeProject = escapeText(projectName);
        String safeRole = escapeText(formatRole(requestedRole));
        String safeMsg = (optionalMessage != null && !optionalMessage.isBlank())
            ? "<blockquote style=\"margin:14px 0;padding:10px 14px;border-left:3px solid #6366F1;background:#f8fafc;color:#334155;\">"
                + escapeText(optionalMessage.trim()) + "</blockquote>"
            : "";

        String reviewUrl = buildTrustedUrl("/invitations/" + urlEncode(invitationId), null);
        String nextStepCopy = recipientRegistered
            ? "Sign in to review the project details and explicitly choose Accept or Decline."
            : "Create or verify an ASTROCODE account using this email address, then sign in to explicitly Accept or Decline.";
        int expiryDays = appProperties.getEmail().getCollaborationInviteExpiryDays();

        String subject = sanitizeHeader("You've been invited to collaborate on " + sanitizePlain(projectName) + " — ASTROCODE");

        String html = wrapHtml(
            "Collaboration invitation",
            "<p style=\"margin:0 0 12px;\"><strong>" + safeInviter + "</strong> has invited you to collaborate on <strong>" + safeProject + "</strong>.</p>"
                + "<p style=\"margin:0 0 12px;\">Requested role: <strong>" + safeRole + "</strong> (expires in " + expiryDays + " days)</p>"
                + safeMsg
                + "<p style=\"margin:0 0 20px;\">" + escapeText(nextStepCopy) + " Project access is only granted after your explicit acceptance.</p>"
                + actionButton("Review invitation", reviewUrl)
        );

        String text = """
            ASTROCODE Collaboration Invitation

            %s invited you to collaborate on "%s" as %s.
            %s
            %s Project access is granted only after you sign in and explicitly Accept:

            %s
            """.formatted(
            sanitizePlain(inviterName),
            sanitizePlain(projectName),
            formatRole(requestedRole),
            (optionalMessage != null && !optionalMessage.isBlank()) ? "Message: " + sanitizePlain(optionalMessage.trim()) + "\n" : "",
            nextStepCopy,
            reviewUrl
        );

        return new EmailSendCommand(
            recipientEmail,
            EmailType.COLLABORATION_INVITATION,
            "collaboration-invitation",
            subject,
            html,
            text,
            null
        );
    }

    public EmailSendCommand buildInvitationAcceptedEmail(
        String ownerEmail,
        String ownerName,
        String recipientName,
        String projectName,
        String role
    ) {
        String projectUrl = buildTrustedUrl("/dashboard?tab=invitations", null);
        String subject = "Your collaboration invitation was accepted — ASTROCODE";

        String html = wrapHtml(
            "Invitation accepted",
            "<p style=\"margin:0 0 12px;\">Hi " + escapeText(ownerName) + ",</p>"
                + "<p style=\"margin:0 0 20px;\"><strong>" + escapeText(recipientName) + "</strong> accepted your invitation to join <strong>"
                + escapeText(projectName) + "</strong> as <strong>" + escapeText(formatRole(role)) + "</strong>.</p>"
                + actionButton("Open ASTROCODE", projectUrl)
        );

        String text = """
            ASTROCODE — Invitation accepted

            Hi %s,

            %s accepted your invitation to collaborate on "%s" (%s).
            View details at %s
            """.formatted(sanitizePlain(ownerName), sanitizePlain(recipientName), sanitizePlain(projectName), formatRole(role), projectUrl);

        return new EmailSendCommand(
            ownerEmail,
            EmailType.INVITATION_ACCEPTED,
            "invitation-accepted",
            sanitizeHeader(subject),
            html,
            text,
            null
        );
    }

    public EmailSendCommand buildInvitationDeclinedEmail(
        String ownerEmail,
        String ownerName,
        String recipientName,
        String projectName
    ) {
        String invitationsUrl = buildTrustedUrl("/dashboard?tab=invitations", null);
        String subject = "Your collaboration invitation was declined — ASTROCODE";

        String html = wrapHtml(
            "Invitation declined",
            "<p style=\"margin:0 0 12px;\">Hi " + escapeText(ownerName) + ",</p>"
                + "<p style=\"margin:0 0 20px;\"><strong>" + escapeText(recipientName) + "</strong> declined your invitation to collaborate on <strong>"
                + escapeText(projectName) + "</strong>. No project access was granted.</p>"
                + actionButton("View Invitations", invitationsUrl)
        );

        String text = """
            ASTROCODE — Invitation declined

            Hi %s,

            %s declined your invitation to collaborate on "%s". No project access was granted.
            Manage invitations at %s
            """.formatted(sanitizePlain(ownerName), sanitizePlain(recipientName), sanitizePlain(projectName), invitationsUrl);

        return new EmailSendCommand(
            ownerEmail,
            EmailType.INVITATION_DECLINED,
            "invitation-declined",
            sanitizeHeader(subject),
            html,
            text,
            null
        );
    }

    public String buildTrustedUrl(String routePath, String query) {
        String base = appProperties.getFrontendUrl();
        if (base == null || base.isBlank()) {
            base = "http://localhost:5173";
        }
        base = base.trim();
        while (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        URI parsed = URI.create(base);
        String scheme = parsed.getScheme() != null ? parsed.getScheme().toLowerCase() : "";
        if (!"https".equals(scheme) && !"http".equals(scheme)) {
            throw new IllegalStateException("Untrusted frontend URL scheme for email links");
        }
        String normalizedPath = routePath.startsWith("/") ? routePath : "/" + routePath;
        if (query != null && !query.isBlank()) {
            return base + normalizedPath + "?" + query;
        }
        return base + normalizedPath;
    }

    private String wrapHtml(String heading, String innerBodyHtml) {
        return """
            <!doctype html>
            <html lang="en">
            <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
            <body style="margin:0;padding:24px 16px;background-color:#f4f4f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
              <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
                <tr>
                  <td style="padding:20px 24px;background:#0b0f19;border-bottom:1px solid #1f2937;">
                    <div style="font-size:16px;font-weight:700;letter-spacing:0.06em;color:#f9fafb;">ASTROCODE</div>
                    <div style="font-size:12px;color:#9ca3af;margin-top:2px;">Code together. Build smarter.</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:24px;font-size:14px;line-height:1.6;color:#1f2937;">
                    <h1 style="margin:0 0 14px;font-size:18px;font-weight:600;color:#111827;">%s</h1>
                    %s
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:11px;color:#6b7280;">
                    ASTROCODE &bull; Collaborative Coding Workspace
                  </td>
                </tr>
              </table>
            </body>
            </html>
            """.formatted(HtmlUtils.htmlEscape(heading), innerBodyHtml);
    }

    private String actionButton(String label, String url) {
        String safeUrl = HtmlUtils.htmlEscape(url);
        String safeLabel = HtmlUtils.htmlEscape(label);
        return "<div style=\"margin:20px 0;\">"
            + "<a href=\"" + safeUrl + "\" style=\"display:inline-block;padding:11px 22px;background:#4F46E5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:13px;\">"
            + safeLabel + "</a></div>"
            + "<p style=\"margin:10px 0 0;font-size:11px;color:#6b7280;word-break:break-all;\">Link: " + safeUrl + "</p>";
    }

    private static String escapeText(String raw) {
        if (raw == null) return "";
        return HtmlUtils.htmlEscape(raw);
    }

    private static String sanitizeHeader(String value) {
        if (value == null) return "";
        return value.replace('\r', ' ').replace('\n', ' ').trim();
    }

    private static String sanitizePlain(String value) {
        if (value == null) return "";
        return value.replace('\r', ' ').replace('\n', ' ').trim();
    }

    private static String formatRole(String role) {
        if ("EDITOR".equalsIgnoreCase(role)) return "Editor";
        if ("VIEWER".equalsIgnoreCase(role)) return "Viewer";
        return sanitizePlain(role);
    }

    private static String urlEncode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
