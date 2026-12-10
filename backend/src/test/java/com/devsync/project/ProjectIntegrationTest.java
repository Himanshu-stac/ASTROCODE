package com.devsync.project;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.devsync.auth.dto.RegisterRequest;
import com.devsync.invitation.dto.CreateInvitationRequest;
import com.devsync.project.dto.CreateFileRequest;
import com.devsync.project.dto.CreateProjectRequest;
import com.devsync.project.dto.UpdateFileRequest;
import com.devsync.project.dto.UpdateProjectRequest;
import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.ProjectRole;
import com.devsync.project.repository.ProjectFileRepository;
import com.devsync.project.repository.ProjectRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ProjectIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ProjectRepository projectRepository;

    @Autowired
    private ProjectFileRepository projectFileRepository;

    @Test
    void createSearchRenameOpenAndDeleteProjectWithOwnershipValidation() throws Exception {
        String ownerToken = registerAndGetToken("proj_owner", "proj_owner@devsync.dev", "Owner User");
        String otherToken = registerAndGetToken("proj_other", "proj_other@devsync.dev", "Other User");

        // Unauthenticated creation rejected
        mockMvc.perform(post("/api/projects")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateProjectRequest("Blocked", "desc", "java"))))
            .andExpect(status().isUnauthorized());

        // Create project
        MvcResult createResult = mockMvc.perform(post("/api/projects")
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateProjectRequest(
                    "Distributed Cache",
                    "CRDT-backed cache prototype",
                    "python"
                ))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.name").value("Distributed Cache"))
            .andExpect(jsonPath("$.defaultLanguage").value("python"))
            .andExpect(jsonPath("$.currentUserRole").value("OWNER"))
            .andExpect(jsonPath("$.memberCount").value(1))
            .andExpect(jsonPath("$.fileCount").value(3))
            .andReturn();

        UUID projectId = UUID.fromString(readJson(createResult).get("id").asText());

        // Search accessible projects
        mockMvc.perform(get("/api/projects")
                .param("search", "cache")
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(projectId.toString()));

        // Other user sees empty list
        mockMvc.perform(get("/api/projects")
                .header("Authorization", "Bearer " + otherToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));

        // Open project returns detail with starter tree (src, main.py, README.md)
        mockMvc.perform(get("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.project.name").value("Distributed Cache"))
            .andExpect(jsonPath("$.members.length()").value(1))
            .andExpect(jsonPath("$.files.length()").value(3));

        // Non-owner cannot rename or delete project
        mockMvc.perform(put("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + otherToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new UpdateProjectRequest("Hijacked", null, null))))
            .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + otherToken))
            .andExpect(status().isForbidden());

        // Owner can rename project
        mockMvc.perform(put("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new UpdateProjectRequest(
                    "Distributed Cache v2",
                    "Updated description",
                    "typescript"
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Distributed Cache v2"))
            .andExpect(jsonPath("$.defaultLanguage").value("typescript"));

        // Owner deletes project and cascade cleans up files
        mockMvc.perform(delete("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isNoContent());

        assertThat(projectRepository.findById(projectId)).isEmpty();
        assertThat(projectFileRepository.countByProjectId(projectId)).isZero();

        mockMvc.perform(get("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isNotFound());
    }

    @Test
    void nestedFoldersFileOperationsAndLanguageInference() throws Exception {
        String ownerToken = registerAndGetToken("tree_owner", "tree_owner@devsync.dev", "Tree Owner");
        UUID projectId = createProject(ownerToken, "Polyglot Workspace", "java");

        // Create nested folders: packages -> core -> utils
        UUID packagesId = createNode(ownerToken, projectId, null, "packages", FileNodeType.FOLDER, null);
        UUID coreId = createNode(ownerToken, projectId, packagesId, "core", FileNodeType.FOLDER, null);
        UUID utilsId = createNode(ownerToken, projectId, coreId, "utils", FileNodeType.FOLDER, null);

        // Create files across supported languages
        UUID javaFileId = createNode(ownerToken, projectId, utilsId, "Solver.java", FileNodeType.FILE, "class Solver {}");
        UUID pyFileId = createNode(ownerToken, projectId, utilsId, "worker.py", FileNodeType.FILE, "print('hi')");
        UUID cFileId = createNode(ownerToken, projectId, utilsId, "fast.c", FileNodeType.FILE, "int main(){}");
        UUID cppFileId = createNode(ownerToken, projectId, utilsId, "graph.cpp", FileNodeType.FILE, "int main(){}");
        UUID jsFileId = createNode(ownerToken, projectId, coreId, "cli.js", FileNodeType.FILE, "console.log(1);");
        UUID tsFileId = createNode(ownerToken, projectId, coreId, "types.ts", FileNodeType.FILE, "export type ID = string;");
        UUID jsonFileId = createNode(ownerToken, projectId, packagesId, "config.json", FileNodeType.FILE, "{\"ok\":true}");
        UUID mdFileId = createNode(ownerToken, projectId, packagesId, "GUIDE.md", FileNodeType.FILE, "# Guide");

        mockMvc.perform(get("/api/files/" + javaFileId).header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.language").value("java"))
            .andExpect(jsonPath("$.parentId").value(utilsId.toString()));
        mockMvc.perform(get("/api/files/" + pyFileId).header("Authorization", "Bearer " + ownerToken))
            .andExpect(jsonPath("$.language").value("python"));
        mockMvc.perform(get("/api/files/" + cFileId).header("Authorization", "Bearer " + ownerToken))
            .andExpect(jsonPath("$.language").value("c"));
        mockMvc.perform(get("/api/files/" + cppFileId).header("Authorization", "Bearer " + ownerToken))
            .andExpect(jsonPath("$.language").value("cpp"));
        mockMvc.perform(get("/api/files/" + jsFileId).header("Authorization", "Bearer " + ownerToken))
            .andExpect(jsonPath("$.language").value("javascript"));
        mockMvc.perform(get("/api/files/" + tsFileId).header("Authorization", "Bearer " + ownerToken))
            .andExpect(jsonPath("$.language").value("typescript"));
        mockMvc.perform(get("/api/files/" + jsonFileId).header("Authorization", "Bearer " + ownerToken))
            .andExpect(jsonPath("$.language").value("json"));
        mockMvc.perform(get("/api/files/" + mdFileId).header("Authorization", "Bearer " + ownerToken))
            .andExpect(jsonPath("$.language").value("markdown"));

        // Duplicate sibling name (case-insensitive) returns 409
        mockMvc.perform(post("/api/projects/" + projectId + "/files")
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateFileRequest(
                    "SOLVER.JAVA", FileNodeType.FILE, utilsId, null, ""
                ))))
            .andExpect(status().isConflict());

        // Prevent moving folder inside its own descendant
        mockMvc.perform(put("/api/files/" + packagesId)
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new UpdateFileRequest(
                    null, null, null, utilsId, false
                ))))
            .andExpect(status().isBadRequest());

        // Rename file and update extension -> infers new language
        mockMvc.perform(put("/api/files/" + jsFileId)
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new UpdateFileRequest(
                    "cli.ts", "console.log('ts');", null, null, false
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("cli.ts"))
            .andExpect(jsonPath("$.language").value("typescript"));

        // Move file to root
        mockMvc.perform(put("/api/files/" + javaFileId)
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new UpdateFileRequest(
                    null, null, null, null, true
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.parentId").doesNotExist());

        // Delete single file
        mockMvc.perform(delete("/api/files/" + mdFileId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isNoContent());

        // Delete nested folder 'packages' -> cascades core, utils, and remaining children
        mockMvc.perform(delete("/api/files/" + packagesId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/files/" + utilsId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/files/" + pyFileId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isNotFound());
        // Moved javaFileId at root still exists
        mockMvc.perform(get("/api/files/" + javaFileId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk());
    }

    @Test
    void projectAuthorizationEnforcesMemberEditorViewerAndOwnerRoles() throws Exception {
        String ownerToken = registerAndGetToken("acl_owner", "acl_owner@devsync.dev", "ACL Owner");
        String editorToken = registerAndGetToken("acl_editor", "acl_editor@devsync.dev", "ACL Editor");
        String viewerToken = registerAndGetToken("acl_viewer", "acl_viewer@devsync.dev", "ACL Viewer");
        String outsiderToken = registerAndGetToken("acl_outsider", "acl_outsider@devsync.dev", "ACL Outsider");

        UUID projectId = createProject(ownerToken, "Secured Repo", "java");

        // Owner cannot assign OWNER role via invitation
        mockMvc.perform(post("/api/projects/" + projectId + "/invitations")
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateInvitationRequest("acl_editor", ProjectRole.OWNER, null))))
            .andExpect(status().isBadRequest());

        // Owner invites EDITOR by username and VIEWER by email
        MvcResult editorInviteRes = mockMvc.perform(post("/api/projects/" + projectId + "/invitations")
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateInvitationRequest("acl_editor", ProjectRole.EDITOR, null))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.requestedRole").value("EDITOR"))
            .andReturn();
        String editorInviteId = readJson(editorInviteRes).get("id").asText();

        // Pending invitee must NOT have access before explicit acceptance
        mockMvc.perform(get("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + editorToken))
            .andExpect(status().isForbidden());

        MvcResult editorMemberRes = mockMvc.perform(post("/api/invitations/" + editorInviteId + "/accept")
                .header("Authorization", "Bearer " + editorToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value("EDITOR"))
            .andReturn();
        UUID editorMemberId = UUID.fromString(readJson(editorMemberRes).get("id").asText());

        MvcResult viewerInviteRes = mockMvc.perform(post("/api/projects/" + projectId + "/invitations")
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateInvitationRequest("acl_viewer@devsync.dev", ProjectRole.VIEWER, null))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.requestedRole").value("VIEWER"))
            .andReturn();
        String viewerInviteId = readJson(viewerInviteRes).get("id").asText();

        mockMvc.perform(post("/api/invitations/" + viewerInviteId + "/accept")
                .header("Authorization", "Bearer " + viewerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value("VIEWER"));

        // Duplicate collaborator invitation rejected with 409
        mockMvc.perform(post("/api/projects/" + projectId + "/invitations")
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateInvitationRequest("acl_editor", ProjectRole.VIEWER, null))))
            .andExpect(status().isConflict());

        // Outsider cannot read project, files, or members
        mockMvc.perform(get("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + outsiderToken))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/projects/" + projectId + "/files")
                .header("Authorization", "Bearer " + outsiderToken))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/projects/" + projectId + "/members")
                .header("Authorization", "Bearer " + outsiderToken))
            .andExpect(status().isForbidden());

        // Editor can create, rename, and delete files, but cannot rename project or invite members
        UUID editorFileId = createNode(editorToken, projectId, null, "EditorWork.java", FileNodeType.FILE, "// ok");
        mockMvc.perform(put("/api/files/" + editorFileId)
                .header("Authorization", "Bearer " + editorToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new UpdateFileRequest("RenamedByEditor.java", null, null, null, false))))
            .andExpect(status().isOk());

        mockMvc.perform(put("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + editorToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new UpdateProjectRequest("NoPerm", null, null))))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/projects/" + projectId + "/invitations")
                .header("Authorization", "Bearer " + editorToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateInvitationRequest("acl_outsider", ProjectRole.VIEWER, null))))
            .andExpect(status().isForbidden());

        // Viewer can read project & files, but cannot create, edit, or delete files
        mockMvc.perform(get("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + viewerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.project.currentUserRole").value("VIEWER"));

        mockMvc.perform(post("/api/projects/" + projectId + "/files")
                .header("Authorization", "Bearer " + viewerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateFileRequest("blocked.py", FileNodeType.FILE, null, null, ""))))
            .andExpect(status().isForbidden());

        mockMvc.perform(put("/api/files/" + editorFileId)
                .header("Authorization", "Bearer " + viewerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new UpdateFileRequest("hack.java", null, null, null, false))))
            .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/files/" + editorFileId)
                .header("Authorization", "Bearer " + viewerToken))
            .andExpect(status().isForbidden());

        // Owner removes editor -> editor immediately loses access
        mockMvc.perform(delete("/api/projects/" + projectId + "/members/" + editorMemberId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + editorToken))
            .andExpect(status().isForbidden());
    }

    private String registerAndGetToken(String username, String email, String fullName) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new RegisterRequest(
                    username,
                    email,
                    "StrongPass123",
                    fullName
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        return readJson(result).get("accessToken").asText();
    }

    private UUID createProject(String token, String name, String defaultLanguage) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/projects")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateProjectRequest(name, "Test project", defaultLanguage))))
            .andExpect(status().isCreated())
            .andReturn();
        return UUID.fromString(readJson(result).get("id").asText());
    }

    private UUID createNode(
        String token,
        UUID projectId,
        UUID parentId,
        String name,
        FileNodeType nodeType,
        String content
    ) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/projects/" + projectId + "/files")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new CreateFileRequest(
                    name,
                    nodeType,
                    parentId,
                    null,
                    content
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        return UUID.fromString(readJson(result).get("id").asText());
    }

    private JsonNode readJson(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }
}
