import { useCallback, useEffect, useState } from 'react';
import { executeCode, extractApiError, fetchExecutionHistory } from '../lib/api';
import type { ExecutionResult, ProjectFileNode } from '../types/api';

const SUPPORTED_EXECUTION_LANGUAGES = new Set(['java', 'python', 'c', 'cpp']);

interface UseCodeExecutionOptions {
  projectId?: string;
  selectedFile: ProjectFileNode | null;
  language: string;
  sourceCode: string;
  onLog?: (level: 'info' | 'success' | 'error', message: string) => void;
  onOpenOutputPanel?: () => void;
}

export function useCodeExecution({
  projectId,
  selectedFile,
  language,
  sourceCode,
  onLog,
  onOpenOutputPanel,
}: UseCodeExecutionOptions) {
  const [stdin, setStdin] = useState('');
  const [executing, setExecuting] = useState(false);
  const [executionResult, setExecutionResult] = useState<ExecutionResult | null>(null);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [executionHistory, setExecutionHistory] = useState<ExecutionResult[]>([]);

  useEffect(() => {
    if (!projectId) {
      setExecutionHistory([]);
      return;
    }
    let cancelled = false;
    void fetchExecutionHistory(projectId)
      .then((items) => {
        if (!cancelled) {
          setExecutionHistory(items);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const runCode = useCallback(async () => {
    onOpenOutputPanel?.();
    if (!selectedFile) {
      setExecutionError('Select a file first to run code.');
      return;
    }
    if (!sourceCode.trim()) {
      setExecutionError('Source code must not be empty.');
      return;
    }
    const normalizedLang = language.toLowerCase();
    if (!SUPPORTED_EXECUTION_LANGUAGES.has(normalizedLang)) {
      setExecutionError(
        `Execution for "${language}" is not supported yet. Supported languages: Java, Python, C, C++.`,
      );
      return;
    }

    setExecuting(true);
    setExecutionError(null);
    onLog?.('info', `Executing ${selectedFile.name} (${normalizedLang.toUpperCase()}) via OnlineCompiler.io...`);

    try {
      const result = await executeCode({
        projectId,
        fileId: selectedFile.id,
        language: normalizedLang,
        sourceCode,
        stdin,
      });
      setExecutionResult(result);
      setExecutionHistory((prev) => [result, ...prev.filter((r) => r.id !== result.id)].slice(0, 25));
      onLog?.(
        result.statusId === 3 ? 'success' : 'error',
        `Execution finished: ${result.status}${result.executionTime ? ` (${result.executionTime}s)` : ''}`,
      );
    } catch (err) {
      const message = extractApiError(err).message;
      setExecutionError(message);
      onLog?.('error', `Execution failed: ${message}`);
    } finally {
      setExecuting(false);
    }
  }, [language, onLog, onOpenOutputPanel, projectId, selectedFile, sourceCode, stdin]);

  const clearOutput = useCallback(() => {
    setExecutionResult(null);
    setExecutionError(null);
  }, []);

  const selectHistoryItem = useCallback((item: ExecutionResult) => {
    setExecutionResult(item);
    setExecutionError(null);
    onOpenOutputPanel?.();
  }, [onOpenOutputPanel]);

  return {
    stdin,
    setStdin,
    executing,
    executionResult,
    executionError,
    executionHistory,
    runCode,
    clearOutput,
    selectHistoryItem,
  };
}
