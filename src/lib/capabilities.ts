import type { BrowserCapabilities, ComputeBackend, QuantizationDtype } from '../types/tts';

interface GpuAdapterLike {
  info?: { vendor?: string; architecture?: string; description?: string };
  requestAdapterInfo?: () => Promise<{ vendor?: string; architecture?: string; description?: string }>;
}

interface GpuLike {
  requestAdapter: () => Promise<GpuAdapterLike | null>;
}

export async function detectBrowserCapabilities(): Promise<BrowserCapabilities> {
  const wasmSupported =
    typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  const crossOriginIsolated = Boolean(window.crossOriginIsolated);
  const cacheStorageSupported = typeof caches !== 'undefined';
  const indexedDbSupported = typeof indexedDB !== 'undefined';

  let webgpuSupported = false;
  let webgpuAdapterInfo: string | undefined;

  try {
    const gpu = (navigator as unknown as { gpu?: GpuLike }).gpu;
    if (gpu && typeof gpu.requestAdapter === 'function') {
      const adapter = await gpu.requestAdapter();
      if (adapter) {
        webgpuSupported = true;
        try {
          const info =
            adapter.info ||
            (typeof adapter.requestAdapterInfo === 'function'
              ? await adapter.requestAdapterInfo()
              : undefined);
          if (info) {
            webgpuAdapterInfo = [info.vendor, info.architecture, info.description]
              .filter(Boolean)
              .join(' ')
              .trim();
          }
        } catch {
          // Adapter info is optional
        }
      }
    }
  } catch {
    webgpuSupported = false;
  }

  const recommendedBackend: ComputeBackend = webgpuSupported ? 'webgpu' : 'wasm';

  return {
    webgpuSupported,
    webgpuAdapterInfo: webgpuAdapterInfo || undefined,
    wasmSupported,
    crossOriginIsolated,
    recommendedBackend,
    cacheStorageSupported,
    indexedDbSupported,
  };
}

export function resolveEffectiveDtype(
  dtypePref: QuantizationDtype,
  backend: ComputeBackend
): Exclude<QuantizationDtype, 'auto'> {
  if (dtypePref !== 'auto') return dtypePref;
  return backend === 'webgpu' ? 'fp32' : 'q8';
}

/**
 * Splits arbitrarily long text into natural sentence-bounded chunks suitable
 * for Kokoro-82M's 510-token phoneme context limit, preserving pacing.
 */
export function splitTextIntoChunks(text: string, maxChars = 320): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const chunks: string[] = [];

  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      chunks.push(para);
      continue;
    }

    const sentences = para.match(/[^.!?]+[.!?]+["')\]”’]*|[^.!?]+$/g) || [para];
    let current = '';

    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;

      if (sentence.length > maxChars) {
        if (current) {
          chunks.push(current.trim());
          current = '';
        }
        // Further split on commas/semicolons/spaces if a single sentence is huge
        const subParts = sentence.split(/(?<=[,;:])\s+/);
        for (const part of subParts) {
          if (part.length > maxChars) {
            const words = part.split(/\s+/);
            let wordBuf = '';
            for (const word of words) {
              if ((wordBuf + ' ' + word).trim().length > maxChars && wordBuf) {
                chunks.push(wordBuf.trim());
                wordBuf = word;
              } else {
                wordBuf = wordBuf ? `${wordBuf} ${word}` : word;
              }
            }
            if (wordBuf.trim()) chunks.push(wordBuf.trim());
          } else if ((current + ' ' + part).trim().length > maxChars && current) {
            chunks.push(current.trim());
            current = part;
          } else {
            current = current ? `${current} ${part}` : part;
          }
        }
      } else if ((current + ' ' + sentence).trim().length > maxChars && current) {
        chunks.push(current.trim());
        current = sentence;
      } else {
        current = current ? `${current} ${sentence}` : sentence;
      }
    }

    if (current.trim()) {
      chunks.push(current.trim());
    }
  }

  return chunks;
}

export function estimateSpeechSeconds(text: string, speed = 1.0): number {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  if (words === 0) return 0;
  // Average natural speaking cadence ~148 WPM at 1.0x
  const baseSeconds = (words / 148) * 60;
  return baseSeconds / Math.max(0.5, speed);
}
