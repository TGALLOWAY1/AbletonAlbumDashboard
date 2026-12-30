# Conventions, and what each one is for

The app-wide rules — components, navigation, chrome, styling — with the
fault each one was written after. CLAUDE.md lists them in a line apiece;
this is why.

> Moved here from CLAUDE.md, which now holds the rules and points to this file for the reasoning.
> Read it before changing this area; when the code changes, change this with it.

## Components and data

- Server components are the default; mark client components with `"use client"` only when they need state, refs, or browser APIs.
- **A client component that opens from a trigger renders that trigger itself.**
  `TrackActionsMenu`, `AddNoteDialog` and `AddResourceDialog` each draw their
  own button and take only its classes or label as props. Passing the trigger
  as `children` from a server component into Radix's `asChild` Slot leaves the
  button out of the HTML the dev server renders, and hydration then fails and
  redraws the whole list — on `/tracks` that was every row. A production
  build happens to inline the element today, so it only showed in dev, where
  a standing hydration error hides the next real one. Pass such a component
  the fields it reads, not a whole `TrackWithDetails`: props cross to the
  browser.
- **An embed across two tables joined by more than one foreign key names the
  key** (`tracks!track_versions_track_id_fkey!inner(…)`). PostgREST will not
  choose between two relationships: the whole read fails with PGRST201.
  Migration 0043 gave `tracks` a second link to `track_versions`
  (`final_version_id`), and the bounce count written before it took the
  Weekly Outcomes widget down in production. Nothing type-checks a select
  string, so `ambiguous-embeds.test.ts` reads the migrations for such pairs
  and every query in `src` for an unhinted embed across one — a new foreign
  key that makes an old query ambiguous fails there, not on the dashboard.
- **Root-layout chrome never throws on a read.** The sidebar's data panels
  (`SidebarFocusPanel`, `SidebarStats`) render inside `src/app/layout.tsx` on
  every page, including on phones where CSS merely hides them. A throw there
  has no page-level `error.tsx` above it: it reaches `global-error.tsx` and
  replaces the whole app, whatever page the user was on — which is how one
  transient Supabase "Gateway Timeout" during a resources-page refresh became
  a full-screen "Something went wrong" for a save that had already succeeded.
  So the chrome catches, logs (`logSupabaseError`) and degrades: the focus
  panel to the plain `SidebarFocusLink`, the stats block to "Unavailable right
  now" rather than confident zeros. The fetchers they call keep throwing — on
  their own pages a failed read *should* reach that page's boundary.
  `layout-chrome-reads.test.ts` asserts the catch.

- Server actions that mutate track-level data must call `revalidateTrackSurfaces(trackId)` from `src/lib/revalidate-track.ts`, which revalidates **both** route shapes plus the dashboard/focus/session surfaces. Do not hand-roll `revalidatePath` lists.
- User-facing errors in client components go through `useToast()` (`src/components/toast.tsx`, provider mounted in the root layout) — never `window.alert()`. `toast(message, { action, duration })` puts one button on the toast ("Undo", "Cancel"); pressing it runs the action and dismisses the toast, and timing out runs nothing. Toasts sit above dialogs (`z-[100]`): most validation errors are raised from inside one, and under the dialog's backdrop the action just looked like it did nothing. Write the message for the person — a schema's messages are user copy (see the widget registry), never a raw Zod string.
- **A caught error is handed to `toastError(e)`, whole — never
  `toast((e as Error).message)`.** ESLint refuses the second form. An error's
  `message` is the framework's wording as often as ours, and there are two
  such failures (`src/lib/action-errors.ts`); the next section is the first.
  The second: **a message thrown inside a server action never reaches the
  browser in a production build.** `throw new Error("That track no longer
  exists.")` arrives as "Minified React error #441" and a `digest` — only
  development shows the words, which is why nobody had seen it.
  `actionErrorMessage` shows "That did not save. Please try again." in its
  place. A server action that refuses must therefore **return** its reason
  (`{ error }`, as most do) rather than throw it. The ones that still throw
  are a known gap: until each is moved over, its refusal reads as "That did
  not save" in production.
- Optimistic UI uses React 19's `useOptimistic` (see `TrackTodoList`).

### A page from before the last update

A page calls the server's functions by ids its own build assigned —
`sha1(key + file + ":" + export)`, where the key is made up by the build and
kept for 14 days in the build cache. Deploy after a longer gap (or rename an
action's file or export) and the ids change. A tab that was opened before the
update still sends the old ones, and the server turns each request away
before running anything: `Failed to find Server Action "40…"` in the server's
log, `Server Action "40…" was not found on the server` in the page.

That is what the first update with a tab still open on a song did. "Log past
session" showed that sentence for three seconds and saved nothing; the
database had no error to show, because nothing had reached it.

It cannot be prevented from inside the old page, and a later navigation would
have fixed it by itself (the router reloads when it meets a newer build) —
but a page nobody navigates away from, with a form on it, is exactly a
session log. So the rules are about the way out:

- **The page says what happened and offers the cure.** `toastError`
  recognises the failure (`isStalePageError`), says the app was updated, and
  keeps the message up for two minutes with a **Reload** button. The reload
  is a full load: `router.refresh()` fetches data for the code the page
  already has, and the code is what is out of date. Pressing Save again does
  not stack a second copy (`ToastOptions.key`). An uncaught one reaches
  `ErrorView`, which offers Reload instead of a "Try again" that would fail
  the same way.
- **A page that asks for a reload makes the reload free first**, and only
  promises what it did (`afterReload`). The wrap-up's answers live on the
  stopped session, which the tab already stores (`WrapUpDraft` —
  docs/focus-sessions.md). The session form is a dialog with nowhere to keep
  anything, so on this failure it sets its entries aside
  (`src/lib/session-form-draft.ts`) and takes them back when it is next
  opened for the same thing — the same session, or a new one on the same
  track. That is not an autosave: closing the form or saving it drops them,
  and they are not offered back after twelve hours.
- **The host can stop it arising.** With `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`
  set, the key never changes, so neither do the ids, and an old page's save
  lands on the new server. Both halves were checked with real builds: same
  key, a page from one build saved to the next; new key, it got the message,
  reloaded, and saved. The README has the steps.

`e2e/stale-tab.spec.ts` makes a page out of date by sending ids the server
has never heard of; everything after that is the real server and the real
page.

## Navigation and chrome

- **A control that says Back goes back.** It is a `BackLink`
  (`src/components/back-link.tsx`), never a `<Link>` to the parent page: a
  link *pushes* the parent, and the parent's own Back then returns to the
  page you just left — "Back to track" on the focus runner and the track's
  Back arrow used to send each other round for ever. The installed app is
  `display: standalone`, so on an iPhone there is no browser Back to escape
  with. Two more ways history grew loops, both now closed: a change of view
  rather than of place (the mobile track's pane tabs, a starter's
  previous/next) *replaces* the entry (`replace` on the link, plus
  `replaceTop`/`replaceRoute` so the nav stack agrees); and a page that is
  finished with (a stopped timer, a logged session) is replaced or unwound
  (`replaceRoute`, `leaveFor` in `src/lib/nav-stack.ts`), never pushed over.
  `NavigationTracker` treats a `popstate` as a step through history
  (`settlePop`), so the phone's own back gesture keeps the stack honest.
  Two things that broke it, both found by pressing Discard a dozen times:
  **a nav destination is never a page that redirects** — the redirect
  replaces its history entry but the tracker has already recorded the
  signpost, so the stack is one longer than history and `leaveFor` goes back
  a step too far (a `/focus` signpost for the phone's Focus tab did this);
  and **`leaveFor` does not `router.refresh()` after `router.replace()`** —
  the refresh raced the navigation and about one time in six won, leaving a
  blank wrap-up page. Only its go-back branch refreshes.

- Persistent chrome (sidebar, mobile header, mobile bottom nav, library
  mini-player) is pinned with `position: fixed`, **never** `sticky`, and its
  positioning classes live in `src/lib/layout-chrome.ts` (`APP_CHROME`).
  `sticky` keeps regressing into "the nav bar moves when I scroll" — an
  ancestor gaining `overflow`, a parent that stops being taller than the bar,
  or horizontal page overflow all unpin it silently. Because fixed chrome is
  out of flow, the scrolling column reserves its space via
  `APP_CHROME.contentColumn` / `.mainPadding`; `layout-chrome.test.ts` asserts
  those offsets still match the chrome's dimensions.

- **The phone's bottom bar is Home, Tracks, Focus, Starters, Resources.**
  Settings is in the header's menu (the drawer lists `NAV_ITEMS`). Focus is
  the one tab with no sidebar nav item — the sidebar's Focus Mode panel is
  its desktop counterpart — and where it goes is decided before the press:
  the runner for the top of the shortlist (`MobileBottomNavChrome` reads
  `getTopPinnedTrackId` on the server, and as root-layout chrome never
  throws), `/focus/new` with nothing pinned, or the running session.

- **There is no Templates page.** It had no table behind it, so nothing on
  it was the user's, and it was being offered as "Already in your studio" on
  the palette page and "From your studio" beside a plan. It was first taken
  out of the nav and then removed outright, with the rest of the code only
  it used. If templates come back they come back stored, as a table and a
  row in `getStudioAssetsCached`.

## Styling, artwork and small screens

- Artwork — track covers, album covers, library artwork, resource thumbnails —
  renders through `CoverArt` (`src/components/cover-art.tsx`), never a bare
  `<img>`. Uploads are full-resolution originals and most slots that show them
  are 24-96px, so `CoverArt` wraps `next/image` to serve a resized, lazy WebP.
  It takes `fill`, so **the calling element must be `relative` and carry its
  own dimensions**, and it requires an explicit `sizes` describing that slot —
  a wrong `sizes` silently undoes the whole thing. Hosts the optimizer may
  fetch from are listed once in `src/lib/image-hosts.ts`, which `next.config.ts`
  and `CoverArt` both read; an unlisted host degrades to a lazy `<img>` rather
  than throwing. Image uploads go through `prepareImageUpload`
  (`src/lib/image-downscale.ts`) and are stored with a one-year `cacheControl`,
  since every storage key is unique per upload.
- Styling: Tailwind utility classes, no CSS modules. Use `cn()` / `tailwind-merge` for conditional classes.
- **Form fields are 16px on touch screens.** iOS zooms the page in whenever it
  focuses a field whose text is under 16px, and never zooms back out;
  client-side navigation then carries the zoom to every later page, which is
  what "I keep pinching the app back to size on my phone" was. `globals.css`
  redefines `--text-xs`/`--text-sm` to 1rem on `input`, `textarea` and
  `select` under `(pointer: coarse)`. Tailwind's size utilities read those
  variables when they apply, so a field's `text-sm` is 14px with a mouse and
  16px on a phone with no class change, and a field with no size is floored
  at `max(1rem, 1em)`. An arbitrary size on a field (`text-[13px]`) skips the
  variables, so fields do not take one; and a layout that only fits the
  desktop size breaks on touch (`SessionFormDialog` puts start and minutes
  side by side only `sm:pointer-fine:`). Never stop the zoom with
  `maximum-scale=1`: it also stops Android users pinch-zooming at all.
  `mobile-zoom.test.ts` compiles the stylesheet to check the rule.
- **A page that is one column on a phone gets its desktop arrangement from
  its own width, and the phone column does not change.** The focus runner,
  `/focus/log` (and the starter wrap-up), `/tracks/new`, `/tracks/[id]/edit`,
  `/albums/new` and the finishing-step notes each wrap
  their root in `@container` and switch with `@3xl:`/`@4xl:` variants, not
  `md:`/`lg:`: the sidebar takes 16rem of a desktop window, so the viewport
  overstates the room by that much. Below the breakpoint the markup is the
  phone's tree exactly — wrappers added for the wide layout are `contents`,
  hidden, or nested `space-y` blocks where margins matter (`contents` boxes
  take none) — and document order matches what is on screen in both. A
  phone screenshot taken before and after such a change should be identical.
- **Nothing is wider than a phone's screen.** Safari shrinks a page whose
  content is wider than the viewport to fit it, so one overflowing element
  reads as the app rescaling itself between pages.
  Rendered user text wraps (`wrap-anywhere`) and its code blocks scroll in
  place (`[&_pre]:overflow-x-auto`); `MarkdownBody` and `NotesEditor` carry
  both. A button-styled label that can hold a name truncates (`BackLink`),
  since button styles never wrap. A row of full-size buttons has to be allowed
  to shrink so it can wrap, which is why `SunoStatusToggle`'s group is not
  `shrink-0`.
