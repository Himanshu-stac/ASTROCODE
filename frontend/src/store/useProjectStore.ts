import { create } from 'zustand';
import {
  addProjectMember,
  createProject,
  createProjectFile,
  deleteProject,
  deleteProjectFile,
  extractApiError,
  fetchProjectDetail,
  fetchProjectFiles,
  fetchProjects,
  removeProjectMember,
  updateProject,
  updateProjectFile,
} from '../lib/api';
import type {
  AddProjectMemberPayload,
  CreateFilePayload,
  CreateProjectPayload,
  ProjectFileNode,
  ProjectMember,
  ProjectSummary,
  UpdateProjectPayload,
} from '../types/api';

interface ProjectState {
  projects: ProjectSummary[];
  projectsLoading: boolean;
  projectsError: string | null;
  searchQuery: string;

  activeProject: ProjectSummary | null;
  members: ProjectMember[];
  files: ProjectFileNode[];
  activeProjectLoading: boolean;
  activeProjectError: string | null;
  selectedFileId: string | null;
  openTabIds: string[];
  draftContents: Record<string, string>;
  savingFileIds: Record<string, boolean>;
  saveErrors: Record<string, string>;
  lastSavedAt: Record<string, string>;
  mutating: boolean;

  setSearchQuery: (query: string) => void;
  loadProjects: (search?: string) => Promise<void>;
  createProject: (payload: CreateProjectPayload) => Promise<ProjectSummary | null>;
  updateProject: (projectId: string, payload: UpdateProjectPayload) => Promise<ProjectSummary | null>;
  deleteProject: (projectId: string) => Promise<boolean>;

  openProject: (projectId: string) => Promise<void>;
  selectFile: (fileId: string | null) => void;
  closeTab: (fileId: string) => void;
  setDraftContent: (fileId: string, content: string) => void;
  clearActiveProject: () => void;

  addCollaborator: (projectId: string, payload: AddProjectMemberPayload) => Promise<ProjectMember | null>;
  removeCollaborator: (projectId: string, memberId: string) => Promise<boolean>;

  createNode: (projectId: string, payload: CreateFilePayload) => Promise<ProjectFileNode | null>;
  renameNode: (fileId: string, name: string) => Promise<ProjectFileNode | null>;
  saveFileContent: (fileId: string, content?: string) => Promise<ProjectFileNode | null>;
  updateFileLanguage: (fileId: string, language: string) => Promise<ProjectFileNode | null>;
  deleteNode: (projectId: string, fileId: string) => Promise<boolean>;
  resetProjectState: () => void;
}

function collectDescendantIds(files: ProjectFileNode[], rootId: string): Set<string> {
  const removed = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of files) {
      if (f.parentId && removed.has(f.parentId) && !removed.has(f.id)) {
        removed.add(f.id);
        changed = true;
      }
    }
  }
  return removed;
}

function pickInitialFileId(files: ProjectFileNode[]): string | null {
  const firstCodeFile = files.find((f) => f.nodeType === 'FILE' && f.name.toLowerCase() !== 'readme.md');
  if (firstCodeFile) return firstCodeFile.id;
  const anyFile = files.find((f) => f.nodeType === 'FILE');
  return anyFile ? anyFile.id : null;
}

const TAB_STORAGE_PREFIX = 'astrocode:ide-tabs:';

function readPersistedTabState(projectId: string): { openTabIds: string[]; selectedFileId: string | null } {
  try {
    const raw = window.sessionStorage.getItem(`${TAB_STORAGE_PREFIX}${projectId}`);
    if (!raw) return { openTabIds: [], selectedFileId: null };
    const parsed = JSON.parse(raw) as { openTabIds?: unknown; selectedFileId?: unknown };
    const openTabIds = Array.isArray(parsed.openTabIds)
      ? parsed.openTabIds.filter((id): id is string => typeof id === 'string')
      : [];
    const selectedFileId = typeof parsed.selectedFileId === 'string' ? parsed.selectedFileId : null;
    return { openTabIds, selectedFileId };
  } catch {
    return { openTabIds: [], selectedFileId: null };
  }
}

function writePersistedTabState(
  projectId: string | undefined,
  openTabIds: string[],
  selectedFileId: string | null,
) {
  if (!projectId) return;
  try {
    window.sessionStorage.setItem(
      `${TAB_STORAGE_PREFIX}${projectId}`,
      JSON.stringify({ openTabIds, selectedFileId }),
    );
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  projects: [],
  projectsLoading: false,
  projectsError: null,
  searchQuery: '',

  activeProject: null,
  members: [],
  files: [],
  activeProjectLoading: false,
  activeProjectError: null,
  selectedFileId: null,
  openTabIds: [],
  draftContents: {},
  savingFileIds: {},
  saveErrors: {},
  lastSavedAt: {},
  mutating: false,

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  loadProjects: async (search) => {
    set({ projectsLoading: true, projectsError: null });
    try {
      const effectiveSearch = search !== undefined ? search : get().searchQuery;
      const projects = await fetchProjects(effectiveSearch);
      set({ projects, projectsLoading: false, projectsError: null });
    } catch (err) {
      const { message } = extractApiError(err);
      set({ projectsLoading: false, projectsError: message });
    }
  },

  createProject: async (payload) => {
    set({ mutating: true });
    try {
      const created = await createProject(payload);
      set((state) => ({
        projects: [created, ...state.projects],
        mutating: false,
      }));
      return created;
    } catch (err) {
      set({ mutating: false });
      throw err;
    }
  },

  updateProject: async (projectId, payload) => {
    set({ mutating: true });
    try {
      const updated = await updateProject(projectId, payload);
      set((state) => ({
        projects: state.projects.map((p) => (p.id === projectId ? updated : p)),
        activeProject: state.activeProject?.id === projectId ? updated : state.activeProject,
        mutating: false,
      }));
      return updated;
    } catch (err) {
      set({ mutating: false });
      throw err;
    }
  },

  deleteProject: async (projectId) => {
    set({ mutating: true });
    try {
      await deleteProject(projectId);
      set((state) => ({
        projects: state.projects.filter((p) => p.id !== projectId),
        activeProject: state.activeProject?.id === projectId ? null : state.activeProject,
        members: state.activeProject?.id === projectId ? [] : state.members,
        files: state.activeProject?.id === projectId ? [] : state.files,
        selectedFileId: state.activeProject?.id === projectId ? null : state.selectedFileId,
        openTabIds: state.activeProject?.id === projectId ? [] : state.openTabIds,
        draftContents: state.activeProject?.id === projectId ? {} : state.draftContents,
        mutating: false,
      }));
      return true;
    } catch (err) {
      set({ mutating: false });
      throw err;
    }
  },

  openProject: async (projectId) => {
    set({ activeProjectLoading: true, activeProjectError: null });
    try {
      const detail = await fetchProjectDetail(projectId);
      const validFileIds = new Set(
        detail.files.filter((f) => f.nodeType === 'FILE').map((f) => f.id),
      );
      const persisted = readPersistedTabState(projectId);

      const inMemoryTabs = get().activeProject?.id === projectId ? get().openTabIds : [];
      const baseTabs = inMemoryTabs.length > 0 ? inMemoryTabs : persisted.openTabIds;
      const filteredTabs = baseTabs.filter((id) => validFileIds.has(id));

      const currentSelected =
        get().activeProject?.id === projectId ? get().selectedFileId : persisted.selectedFileId;
      const selectedFileId =
        currentSelected && validFileIds.has(currentSelected)
          ? currentSelected
          : filteredTabs[0] ?? pickInitialFileId(detail.files);

      const nextOpenTabIds =
        selectedFileId && !filteredTabs.includes(selectedFileId)
          ? [...filteredTabs, selectedFileId]
          : filteredTabs;

      const draftContents: Record<string, string> = {};
      for (const file of detail.files) {
        if (file.nodeType === 'FILE') {
          draftContents[file.id] = file.content;
        }
      }

      writePersistedTabState(projectId, nextOpenTabIds, selectedFileId);

      set({
        activeProject: detail.project,
        members: detail.members,
        files: detail.files,
        selectedFileId,
        openTabIds: nextOpenTabIds,
        draftContents,
        savingFileIds: {},
        saveErrors: {},
        activeProjectLoading: false,
        activeProjectError: null,
        projects: get().projects.map((p) => (p.id === projectId ? detail.project : p)),
      });
    } catch (err) {
      const { message } = extractApiError(err);
      set({
        activeProject: null,
        members: [],
        files: [],
        selectedFileId: null,
        openTabIds: [],
        draftContents: {},
        activeProjectLoading: false,
        activeProjectError: message,
      });
    }
  },

  selectFile: (fileId) =>
    set((state) => {
      if (!fileId) {
        writePersistedTabState(state.activeProject?.id, state.openTabIds, null);
        return { selectedFileId: null };
      }
      const target = state.files.find((f) => f.id === fileId && f.nodeType === 'FILE');
      if (!target) {
        return state;
      }
      const openTabIds = state.openTabIds.includes(fileId)
        ? state.openTabIds
        : [...state.openTabIds, fileId];
      const draftContents =
        state.draftContents[fileId] !== undefined
          ? state.draftContents
          : { ...state.draftContents, [fileId]: target.content };
      writePersistedTabState(state.activeProject?.id, openTabIds, fileId);
      return { selectedFileId: fileId, openTabIds, draftContents };
    }),

  closeTab: (fileId) =>
    set((state) => {
      const idx = state.openTabIds.indexOf(fileId);
      if (idx === -1) return state;
      const nextTabs = state.openTabIds.filter((id) => id !== fileId);
      let nextSelected = state.selectedFileId;
      if (state.selectedFileId === fileId) {
        nextSelected = nextTabs[idx] ?? nextTabs[idx - 1] ?? null;
      }
      writePersistedTabState(state.activeProject?.id, nextTabs, nextSelected);
      return { openTabIds: nextTabs, selectedFileId: nextSelected };
    }),

  setDraftContent: (fileId, content) =>
    set((state) => ({
      draftContents: { ...state.draftContents, [fileId]: content },
      saveErrors: { ...state.saveErrors, [fileId]: '' },
    })),

  clearActiveProject: () =>
    set({
      activeProject: null,
      members: [],
      files: [],
      selectedFileId: null,
      openTabIds: [],
      draftContents: {},
      savingFileIds: {},
      saveErrors: {},
      lastSavedAt: {},
      activeProjectError: null,
    }),

  addCollaborator: async (projectId, payload) => {
    set({ mutating: true });
    try {
      const member = await addProjectMember(projectId, payload);
      set((state) => ({
        members: [...state.members, member],
        activeProject:
          state.activeProject?.id === projectId
            ? { ...state.activeProject, memberCount: state.activeProject.memberCount + 1 }
            : state.activeProject,
        projects: state.projects.map((p) =>
          p.id === projectId ? { ...p, memberCount: p.memberCount + 1 } : p,
        ),
        mutating: false,
      }));
      return member;
    } catch (err) {
      set({ mutating: false });
      throw err;
    }
  },

  removeCollaborator: async (projectId, memberId) => {
    set({ mutating: true });
    try {
      await removeProjectMember(projectId, memberId);
      set((state) => ({
        members: state.members.filter((m) => m.id !== memberId),
        activeProject:
          state.activeProject?.id === projectId
            ? { ...state.activeProject, memberCount: Math.max(1, state.activeProject.memberCount - 1) }
            : state.activeProject,
        projects: state.projects.map((p) =>
          p.id === projectId ? { ...p, memberCount: Math.max(1, p.memberCount - 1) } : p,
        ),
        mutating: false,
      }));
      return true;
    } catch (err) {
      set({ mutating: false });
      throw err;
    }
  },

  createNode: async (projectId, payload) => {
    set({ mutating: true });
    try {
      const created = await createProjectFile(projectId, payload);
      const updatedFiles = await fetchProjectFiles(projectId);
      set((state) => {
        const nextOpenTabs =
          created.nodeType === 'FILE' && !state.openTabIds.includes(created.id)
            ? [...state.openTabIds, created.id]
            : state.openTabIds;
        const nextSelected = created.nodeType === 'FILE' ? created.id : state.selectedFileId;
        const nextDrafts =
          created.nodeType === 'FILE'
            ? { ...state.draftContents, [created.id]: created.content }
            : state.draftContents;
        writePersistedTabState(projectId, nextOpenTabs, nextSelected);
        return {
          files: updatedFiles,
          openTabIds: nextOpenTabs,
          selectedFileId: nextSelected,
          draftContents: nextDrafts,
          activeProject:
            state.activeProject?.id === projectId
              ? { ...state.activeProject, fileCount: updatedFiles.length }
              : state.activeProject,
          projects: state.projects.map((p) =>
            p.id === projectId ? { ...p, fileCount: updatedFiles.length } : p,
          ),
          mutating: false,
        };
      });
      return created;
    } catch (err) {
      set({ mutating: false });
      throw err;
    }
  },

  renameNode: async (fileId, name) => {
    set({ mutating: true });
    try {
      const updated = await updateProjectFile(fileId, { name });
      set((state) => ({
        files: state.files.map((f) => (f.id === fileId ? updated : f)),
        mutating: false,
      }));
      return updated;
    } catch (err) {
      set({ mutating: false });
      throw err;
    }
  },

  saveFileContent: async (fileId, content) => {
    const targetContent = content !== undefined ? content : get().draftContents[fileId];
    if (targetContent === undefined) return null;

    set((state) => ({
      savingFileIds: { ...state.savingFileIds, [fileId]: true },
      saveErrors: { ...state.saveErrors, [fileId]: '' },
    }));
    try {
      const updated = await updateProjectFile(fileId, { content: targetContent });
      set((state) => ({
        files: state.files.map((f) => (f.id === fileId ? updated : f)),
        savingFileIds: { ...state.savingFileIds, [fileId]: false },
        lastSavedAt: { ...state.lastSavedAt, [fileId]: updated.updatedAt },
      }));
      return updated;
    } catch (err) {
      const { message } = extractApiError(err);
      set((state) => ({
        savingFileIds: { ...state.savingFileIds, [fileId]: false },
        saveErrors: { ...state.saveErrors, [fileId]: message },
      }));
      throw err;
    }
  },

  updateFileLanguage: async (fileId, language) => {
    set({ mutating: true });
    try {
      const updated = await updateProjectFile(fileId, { language });
      set((state) => ({
        files: state.files.map((f) => (f.id === fileId ? updated : f)),
        mutating: false,
      }));
      return updated;
    } catch (err) {
      set({ mutating: false });
      throw err;
    }
  },

  deleteNode: async (projectId, fileId) => {
    set({ mutating: true });
    try {
      await deleteProjectFile(fileId);
      set((state) => {
        const removedIds = collectDescendantIds(state.files, fileId);
        const remaining = state.files.filter((f) => !removedIds.has(f.id));
        const nextTabs = state.openTabIds.filter((id) => !removedIds.has(id));
        const nextSelected =
          state.selectedFileId && removedIds.has(state.selectedFileId)
            ? nextTabs[0] ?? pickInitialFileId(remaining)
            : state.selectedFileId;
        const nextDrafts = { ...state.draftContents };
        for (const id of removedIds) {
          delete nextDrafts[id];
        }
        writePersistedTabState(projectId, nextTabs, nextSelected);
        return {
          files: remaining,
          openTabIds: nextTabs,
          selectedFileId: nextSelected,
          draftContents: nextDrafts,
          activeProject:
            state.activeProject?.id === projectId
              ? { ...state.activeProject, fileCount: remaining.length }
              : state.activeProject,
          projects: state.projects.map((p) =>
            p.id === projectId ? { ...p, fileCount: remaining.length } : p,
          ),
          mutating: false,
        };
      });
      return true;
    } catch (err) {
      set({ mutating: false });
      throw err;
    }
  },

  resetProjectState: () =>
    set({
      projects: [],
      projectsLoading: false,
      projectsError: null,
      searchQuery: '',
      activeProject: null,
      members: [],
      files: [],
      activeProjectLoading: false,
      activeProjectError: null,
      selectedFileId: null,
      openTabIds: [],
      draftContents: {},
      savingFileIds: {},
      saveErrors: {},
      lastSavedAt: {},
      mutating: false,
    }),
}));
