import loader from '@monaco-editor/loader';

let configurePromise: Promise<void> | null = null;

/**
 * Configures @monaco-editor/loader once to use local Vite-bundled Monaco API,
 * Vite Web Workers, and only the language grammars supported by ASTROCODE
 * instead of downloading all 81 languages from jsDelivr CDN.
 */
export function ensureMonacoConfigured(): Promise<void> {
  if (import.meta.env.MODE === 'test' || typeof window === 'undefined') {
    return Promise.resolve();
  }
  if (configurePromise) {
    return configurePromise;
  }

  configurePromise = (async () => {
    const [monaco, editorWorkerMod, jsonWorkerMod] = await Promise.all([
      import('monaco-editor/esm/vs/editor/editor.api.js'),
      import('monaco-editor/esm/vs/editor/editor.worker?worker'),
      import('monaco-editor/esm/vs/language/json/json.worker?worker'),
      import('monaco-editor/esm/vs/basic-languages/java/java.contribution.js'),
      import('monaco-editor/esm/vs/basic-languages/python/python.contribution.js'),
      import('monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution.js'),
      import('monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js'),
      import('monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution.js'),
      import('monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js'),
      import('monaco-editor/esm/vs/basic-languages/sql/sql.contribution.js'),
      import('monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution.js'),
      import('monaco-editor/esm/vs/basic-languages/shell/shell.contribution.js'),
      import('monaco-editor/esm/vs/language/json/monaco.contribution.js'),
    ]);

    const EditorWorker = editorWorkerMod.default;
    const JsonWorker = jsonWorkerMod.default;
    const globalWithMonaco = self as typeof globalThis & {
      MonacoEnvironment?: { getWorker: (workerId: string, label: string) => Worker };
    };

    if (!globalWithMonaco.MonacoEnvironment) {
      globalWithMonaco.MonacoEnvironment = {
        getWorker(_workerId: string, label: string) {
          if (label === 'json') {
            return new JsonWorker();
          }
          return new EditorWorker();
        },
      };
    }

    if (typeof loader?.config === 'function') {
      loader.config({ monaco });
    }
  })().catch((err) => {
    configurePromise = null;
    throw err;
  });

  return configurePromise;
}
