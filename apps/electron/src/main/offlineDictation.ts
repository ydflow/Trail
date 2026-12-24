import { execFile } from 'node:child_process';
import { join } from 'node:path';
import type { MessageBoxOptions } from 'electron';

type Language = 'zh-CN' | 'en-US';
export interface DictationGate {
  access: () => boolean;
  supports: (language: Language, signal: AbortSignal) => Promise<boolean>;
  confirm: (options: MessageBoxOptions) => Promise<{ response: number }>;
}

export async function authorizeDictation(language: unknown, gate: DictationGate, signal: AbortSignal) {
  if (language !== 'zh-CN' && language !== 'en-US') return 'unavailable';
  const allowed = () => !signal.aborted && gate.access();
  if (!allowed()) return 'denied';
  if (!await gate.supports(language, signal)) return 'unavailable';
  if (!allowed()) return 'denied';
  const zh = language === 'zh-CN';
  const { response } = await gate.confirm({
    type: 'question', title: 'Trail', defaultId: 0, cancelId: 0, signal,
    message: zh ? '允许研迹使用麦克风听写一句话？' : 'Allow Trail to dictate one sentence using the microphone?',
    detail: zh ? 'Windows 将在本机识别普通话，最长 15 秒。音频不会保存或上传。文字会加入研究问题。'
      : 'Windows will recognize US English on this device for up to 15 seconds. Audio is neither saved nor uploaded. The text will appear in your question.',
    buttons: zh ? ['取消', '仅允许这一次'] : ['Cancel', 'Allow once'],
  });
  return response === 1 && allowed() ? language : 'denied';
}

// Only the in-process Windows Desktop recognizers. No shell, profiles, remote
// services, scripts on disk, user text, or application secrets in the worker.
const systemRoot = process.env.SystemRoot ?? '';
const load = `
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1) { exit 1 }
[void][Reflection.Assembly]::Load('System.Speech, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35')
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
`;
const probe = `
foreach ($item in [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()) {
  if ($item.Id -eq $id) { [Console]::Write('ready'); break }
}
`;
const listen = `
$engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($id)
try {
  $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
  $engine.SetInputToDefaultAudioDevice()
  $result = $engine.Recognize([TimeSpan]::FromSeconds(7))
  if ($null -ne $result) { [Console]::Write($result.Text) }
} finally {
  $engine.Dispose()
}
`;

function windowsSpeech(language: Language, action: 'probe' | 'listen', signal: AbortSignal) {
  if (process.platform !== 'win32' || !/^[a-z]:\\Windows$/i.test(systemRoot) || signal.aborted) {
    return Promise.resolve(undefined);
  }
  const folder = join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0');
  const select = language === 'zh-CN' ? "$id = 'MS-2052-80-DESK'" : "$id = 'MS-1033-80-DESK'";
  return new Promise<string | undefined>(resolve => {
    execFile(join(folder, 'powershell.exe'), [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden',
      '-Command', load + select + (action === 'probe' ? probe : listen),
    ], {
      cwd: folder, windowsHide: true, shell: false, encoding: 'utf8', maxBuffer: 8192,
      timeout: action === 'probe' ? 5000 : 15000, signal,
      env: { SystemRoot: systemRoot, windir: systemRoot },
    }, (error, text) => resolve(error || signal.aborted ? undefined : text.trim()));
  });
}

export async function supportsLocalDictation(language: Language, signal: AbortSignal) {
  return (await windowsSpeech(language, 'probe', signal)) === 'ready';
}

export async function dictateOnce(language: unknown, host: Omit<DictationGate, 'supports'>, signal: AbortSignal) {
  const choice = await authorizeDictation(language, { ...host, supports: supportsLocalDictation }, signal);
  if (choice === 'denied' || choice === 'unavailable') return { status: choice };
  const text = await windowsSpeech(choice, 'listen', signal);
  if (signal.aborted || !host.access()) return { status: 'denied' };
  if (text === undefined) return { status: 'unavailable' };
  return text ? { status: 'ok', text } : { status: 'empty' };
}
