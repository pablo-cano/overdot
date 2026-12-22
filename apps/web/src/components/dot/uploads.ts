import {
  apiErrorSchema,
  resourceIdSchema,
  artifactMetadataSchema,
  type ArtifactMetadata,
  type ApiError,
} from '@overdot/core';
import { workspaceMutationHeaders } from '@/lib/http-client';

type Uploaded<T> = Promise<{ data: T; error?: never } | { error: ApiError; data?: never }>;
export function upload(file: File, request: { conversationId: string; requestId: string }): Uploaded<ArtifactMetadata>;
export function upload(file: File, request: { first: unknown }): Uploaded<{ id: string }>;
export async function upload(
  file: File,
  request: { conversationId: string; requestId: string } | { first: unknown },
): Uploaded<{ id: string } | ArtifactMetadata> {
  const params = new URLSearchParams({ filename: file.name });
  const first = 'first' in request;
  if (!first) {
    params.set('conversationId', request.conversationId);
    params.set('requestId', request.requestId);
    params.set('forChat', '1');
  }
  const payload = first ? new Blob([JSON.stringify(request.first), '\n', file]) : file;
  try {
    const response = await fetch((first ? '/api/dot/upload?' : '/api/files?') + params, {
      method: 'POST',
      headers: { ...workspaceMutationHeaders(), 'content-type': 'application/octet-stream' },
      body: payload,
    });
    const data = await response.json();
    if (!response.ok) return { error: apiErrorSchema.safeParse(data.error).data ?? ('unexpected' as ApiError) };
    return first ? { data: resourceIdSchema.parse(data) } : { data: artifactMetadataSchema.parse(data) };
  } catch {
    return { error: 'unexpected' as const };
  }
}
