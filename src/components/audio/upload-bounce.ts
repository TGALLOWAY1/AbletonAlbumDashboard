import { addVersionRecord } from "@/app/actions/versions";
import { readAudioDuration } from "@/components/audio/read-audio-duration";
import {
  audioContentType,
  audioUploadBody,
  audioUploadErrorMessage,
  bounceLabelFromFileName,
} from "@/lib/audio-upload";
import { getBrowserSupabase } from "@/lib/supabase/browser";

/**
 * Upload one bounce and file it under a track. Browser only.
 *
 * The one path a bounce takes into the app, shared by the track log's upload
 * box and the "Add bounces" dialog so a file is stored, typed and labelled
 * the same way from either. Throws an `Error` whose message is written for
 * the person; the caller toasts it.
 */
export async function uploadBounce(input: {
  trackId: string;
  file: File;
  /** Defaults to the file's own name without its audio extension. */
  label?: string;
}): Promise<void> {
  const { trackId, file } = input;
  const label = input.label?.trim() || bounceLabelFromFileName(file.name);
  const ext = file.name.split(".").pop() ?? "bin";
  const key = `${trackId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  // Derived rather than taken from File.type: iCloud hands Safari files with
  // an empty type, which Storage rejects. See src/lib/audio-upload.ts.
  const contentType = audioContentType(file);

  const { error } = await getBrowserSupabase()
    .storage.from("track-audio")
    .upload(key, audioUploadBody(file, contentType), { contentType });
  if (error) throw new Error(audioUploadErrorMessage(error, contentType));

  const duration = await readAudioDuration(file);
  await addVersionRecord({ trackId, label, storagePath: key, durationSeconds: duration });
}
