import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { CoverImageUpload } from "@/components/cover-image-upload";
import { SubmitButton } from "@/components/submit-button";
import { createTrack } from "@/app/actions/tracks";
import { listAlbums } from "@/lib/data/album";

export const dynamic = "force-dynamic";

export default async function NewTrackPage({
  searchParams,
}: {
  searchParams?: Promise<{ album?: string }>;
}) {
  const sp = (await searchParams) ?? {};
  const albums = await listAlbums();
  const activeAlbum = albums.find((a) => a.is_active);
  const defaultAlbumId = sp.album ?? activeAlbum?.id ?? "";

  return (
    <div className="@container">
      <div className="mx-auto max-w-xl @3xl:max-w-4xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Add a track</h1>
          <Button asChild variant="ghost" size="sm">
            <Link href="/">Cancel</Link>
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Track details</CardTitle>
          </CardHeader>
          <CardContent>
            {/* One column under 48rem of page width; from there the fields
                pair up two to a row. `@3xl` reads the page's own width, so
                the sidebar is accounted for. Document order is row order. */}
            <form
              action={createTrack}
              className="flex flex-col gap-5 @3xl:grid @3xl:grid-cols-2 @3xl:items-start @3xl:gap-x-6"
            >
              <div className="grid gap-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  name="name"
                  placeholder="Untitled"
                  required
                  maxLength={120}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="tags">Tags</Label>
                <Input
                  id="tags"
                  name="tags"
                  placeholder="house, dark, melodic"
                />
                <p className="text-xs text-muted-foreground">
                  Comma-separated. Free text — use whatever helps you find it.
                  Genre is set on the album, not here.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 @3xl:contents">
                <div className="grid gap-2">
                  <Label htmlFor="song_key">Key</Label>
                  <Input
                    id="song_key"
                    name="song_key"
                    placeholder="e.g. Am, F#m, C"
                    maxLength={20}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="bpm">BPM</Label>
                  <Input
                    id="bpm"
                    name="bpm"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={999}
                    placeholder="e.g. 140"
                  />
                </div>
              </div>

              <div className="grid gap-2">
                <Label>Cover image</Label>
                <CoverImageUpload
                  name="cover_image_url"
                  pathPrefix="covers/new"
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="album_id">Album</Label>
                <select
                  id="album_id"
                  name="album_id"
                  defaultValue={defaultAlbumId}
                  className="flex h-9 w-full rounded-md border border-border bg-surface-2 px-3 text-sm text-foreground"
                >
                  <option value="">No album</option>
                  {albums.map((a) => (
                    <option key={a.id} value={a.id}>
                      {(a.title?.trim() || "Untitled album") +
                        (a.is_active ? " · active" : "")}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Defaults to your active album.{" "}
                  <Link href="/albums/new" className="underline">
                    Create a new album
                  </Link>
                  .
                </p>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="status">Where does this go?</Label>
                <select
                  id="status"
                  name="status"
                  defaultValue="active"
                  className="flex h-9 w-full rounded-md border border-border bg-surface-2 px-3 text-sm text-foreground"
                >
                  <option value="active">Active</option>
                  <option value="backlog">Backlog</option>
                </select>
                {/* No cap here any more: `status` says where a track is in its
                    life, and there is no reason to limit how many songs are
                    alive. The limit that matters — five at a time — moved to the
                    dashboard pin (migration 0027). */}
                <p className="text-xs text-muted-foreground">
                  An active track is pinned to your dashboard while fewer than
                  five are. After that, pin the ones you&apos;re actually
                  working on yourself — backlog tracks wait until you do.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 @3xl:col-span-2">
                <Button asChild variant="ghost">
                  <Link href="/">Cancel</Link>
                </Button>
                <SubmitButton pendingText="Creating…">Create track</SubmitButton>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
