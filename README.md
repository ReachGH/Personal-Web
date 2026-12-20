# Reach portfolio

A personal software developer portfolio for Sovanreach In (Reach). The design uses warm ivory, charcoal, muted sage and a restrained terracotta accent, with locally hosted DM Sans and Space Grotesk fonts. The application is independent of the OnboardHQ and CRM codebases.

## Local development

Use Node.js 20.9 or newer and npm. Node.js 24 was used during implementation.

```powershell
npm ci
npm run dev
```

Visit <http://localhost:3000>.

```powershell
npm run lint
npm run typecheck
npm run format:check
npm run build
npm run start
```

The production build prerenders the homepage, three case studies, social image, icons, robots and sitemap. There is no database, contact backend, analytics or authentication. Email opens the visitor’s email application.

## Light and dark themes

The header toggle follows the system colour preference until a visitor chooses a theme. Choices are saved locally, work across page navigation and reloads, and synchronise between tabs. If browser storage is unavailable, the toggle still works for the current page session. A small head script applies the theme before React loads to avoid a light flash.

Shared light colours are in `app/tokens.css`, with dark palette overrides in `app/themes.css`. Component-specific dark styles live in the component's CSS Module. Theme behaviour lives in `components/theme-toggle.tsx` and `lib/theme.ts`. No theme library or server-side preference storage is required.

## Header navigation

Every page uses the same full-width sticky header with the lowercase `sovanreach in.` wordmark always visible. Scrolling does not change its size or layout. The wordmark scrolls to the top on the homepage and links home from case studies. Section links form one group; the résumé button and theme control form a second group. On mobile, the name uses two lines and a menu button replaces the section links, while the résumé and theme controls stay visible.

## Hero portrait

The hero uses the owner's supplied photo with its background removed. The transparent asset is `public/images/reach-portrait.png`; the layout is in `components/hero.tsx` and `components/hero.module.css`. The layout crops the bottom 10%, keeping most of the folded arms visible, with a gradual fade over the final 15% of the frame. The portrait sits beside a short personal introduction beginning “Hi, I’m Reach.”; on narrow screens, the portrait precedes the introduction. The separate About section and duplicated photo greeting have been removed, with space below the image reserved for the orbit. See [portrait provenance and the exact edit prompt](docs/portrait-asset.md) for the built-in imagegen workflow used to prepare the asset.

The original `r.` monogram is a softly shaded, matte Three.js sphere with matching marks on opposite sides, spinning upright once every ten seconds. It slows while a mark faces the viewer and speeds through edge-on views so the lettering stays readable for longer, without stopping or reversing. A perspective camera renders its 24-second path around the portrait. The sphere travels closer on the near pass and farther away behind the portrait. Two trailing dots follow the same speed curve with short time delays. The dashed track gradually changes dash length, weight and opacity with depth, passing behind and in front of the portrait. A fine halo accompanies the sphere, with very light diffuse shading and no reflective highlights or cast shadows. Drag and release to throw the sphere. Throw upward to send it away or downward to bring it closer. A tap, a click or a keyboard press gives it a flick. The ball bounces across the full width of the hero before curving back into orbit. Catch it midair to throw it again. The two trail dots follow each bounce. The renderer loads on demand, bounds its drawing-buffer size, caps rendering at 30 fps and stops when offscreen or in a hidden tab. Reduced motion and unavailable WebGL use the stationary or orbiting CSS fallback as appropriate. See [the sphere rendering budget and measured optimizations](docs/monogram-sphere.md).

## Browser checks

```powershell
npm run build
npm run test:e2e
```

Tests use installed Google Chrome, start a production server on `127.0.0.1:3100` when needed, and run desktop and Pixel-sized Chromium profiles. To use Playwright’s bundled Chromium instead, remove `channel: "chrome"` from both projects in `playwright.config.ts` and run `npx playwright install chromium`.

The suite covers the four public pages, automated WCAG A/AA checks, runtime errors, case-study navigation, inline screenshot loading, mobile-menu dismissal and focus, résumé downloads, contact destinations, metadata, missing routes, keyboard skip navigation, reduced motion and 320px overflow. It saves local full-page screenshots under `test-results/`. Browser automation supplements manual visual review; it is not a claim of universal browser or assistive-technology compatibility.

## Structure

```text
app/                  Homepage, case studies, layout, styles and metadata
components/           Navigation, project screenshots, infrastructure diagram and shared sections
data/profile.ts       Contact, experience and skill categories
data/projects.ts      Three featured stories and three supporting projects
data/screenshots.ts   Original project images, descriptions and captions
lib/site.ts           Deployment origin and indexing configuration
public/               Sanitised résumé, hero portrait and approved project screenshots
scripts/              Optional résumé preparation tool
tests/                Browser and accessibility checks
```

## Styling ownership

`app/globals.css` contains resets, base typography, accessibility defaults and explicitly shared utilities such as `.container`, `.page-section` and `.section-title`. Component presentation belongs in the adjacent `<component>.module.css` file; its responsive and dark-theme rules stay in that same file. The homepage composes separate Hero, Experience, Skills and Education components, with project-section layout in `app/home.module.css`. Case-study layout is scoped in `app/projects/[slug]/project.module.css`.

Use the shared `--space-*` scale in `app/tokens.css` for repeated padding, margins and gaps. The number is a multiple of 4px: `--space-3` is 12px, `--space-4` is 16px and `--space-6` is 24px. Illustration coordinates and other precise geometry can retain literal values. Paragraph leading uses `--leading-body` and `--leading-compact`.

Project visuals receive a `presentation` of `personal`, `featured` or `case`. Each visual owns its sizing; card and case-study styles do not reach into another component's classes. The header passes its theme-control styling through the toggle's `className` prop. Browser tests use accessible names and stable `data-ui` hooks; orbit lifecycle code uses dedicated `data-orbit-*` hooks, independent of generated CSS class names.

## Content updates

- Edit `data/profile.ts` for contact links, experience and skills. Education and the short introduction are in `components/education.tsx` and `components/hero.tsx`.
- Experience entries group company, role, dates and location together, followed by two contribution highlights. They use two columns on desktop and stack below 900px.
- Edit `data/projects.ts` for project copy, contribution summaries, technologies and supporting-project links. Featured project routes are generated from this data. Keep project slugs stable when revising copy.
- Homepage sections use full-width alternating backgrounds, thin top dividers and shared responsive `.page-section` spacing. Personal projects keep their content aligned inside a `.container`; `--section-tint` controls the quieter personal-project and skills backgrounds in each theme.
- Homepage text uses explicit heading line heights, compact gaps between related descriptions, tags and links, and natural wrapping for short final lines. Main body copy and expanded project overviews use 1.55 line spacing; short supporting-project summaries use 1.45. Expanded overviews keep 12px paragraph breaks and a 72ch reading width. Section spacing is separate from the tighter spacing within entries; education spacing comes from its grid rather than stacked card padding.
- The homepage leads with professional work (Carelever and Sabai Code), followed by Personal projects: the hosting case study and a compact expandable list containing the status bot and two coursework projects. Each small project shows a short summary; clicking or tapping anywhere in its row toggles the full overview, technologies and available source link. The heading button also supports keyboard activation and Escape closes an expanded row. Source links open independently, and selecting overview text leaves the row open. Collapsed overviews and source links are excluded from focus and the accessibility tree. Both professional case studies get a larger card. Case-study headings identify professional or personal work, and the supporting descriptions retain coursework context.
- OnboardHQ and Sabai Code use the supplied original screenshots, approved by the owner for the portfolio and repository. The Sabai Code images show the EzePick grocery prototype. `data/screenshots.ts` stores static image imports, alternative text and captions; `components/project-screenshots.tsx` renders responsive inline images. The original files are preserved in `public/projects/`, while `next/image` serves appropriately sized previews.
- Homepage cards use layered real screenshots: overlapping CRM/client windows for OnboardHQ, and one main EzePick phone with a smaller product-detail card. `components/screenshot-artwork.tsx` and `components/screenshot-artwork.module.css` control the composition, light/dark backgrounds and hover/focus motion. CSS clips the grocery images' surrounding artboard margins and selects the product detail; the image files remain unchanged. Motion respects the existing reduced-motion setting.
- Case-study screenshots are displayed directly with short titles and captions. Their layouts are in `components/project-screenshots.module.css`. OnboardHQ has a dashboard cover and three additional screenshots; Sabai Code retains all three prototype screens, stacked on narrow screens.
- The infrastructure illustration remains code-native in `components/project-visual.tsx`, styled in `components/project-visual.module.css`. It distinguishes the Minecraft and Palworld setups and is explicitly labelled conceptual.
- To add or replace a screenshot, place the reviewed image in `public/projects/`, update its entry in `data/screenshots.ts` and the project's `visualNote` if needed. Check permission and visible information for new assets before including them.
- There are no invented GitHub project links. Only the verified CIFAR-10 repository is linked for the supporting projects.

## Updating the résumé

The public file is `public/Sovanreach_In_Resume.pdf`. The original supplied PDF is kept locally and is excluded from Git. The public derivative removes the phone number and a company-specific quantitative result pending disclosure approval. The original is untouched.

For a replacement, export a reviewed public PDF directly to that filename. For the original supplied format, the optional helper performs actual PDF redaction:

```powershell
python -m pip install pymupdf
python scripts/prepare-resume.py In_Sovanreach_Resume.pdf
```

The helper is tailored to the supplied résumé. It fails if expected private fields cannot be found. Always check text extraction, links and appearance after replacing a PDF. Do not copy an unreviewed original into `public/`.

## Vercel deployment

Deploy only after the owner approves publication and the company-project wording has been reviewed.

1. Import the GitHub repository into Vercel.
2. Use the repository root as the **Root Directory** and select **Next.js** as the framework.
3. Use the standard `npm run build` command. No custom output directory is needed.
4. Set `NEXT_PUBLIC_SITE_URL` to the approved HTTPS origin, such as your actual custom domain, without a path.
5. Build and inspect the deployment, social preview, download and contact links.

Local builds and previews default to `noindex` with `Disallow: /` and an empty sitemap. Setting `NEXT_PUBLIC_SITE_URL` enables indexing, canonical URLs and the four-page sitemap. Unset builds use Vercel’s provided origin for metadata when available, or localhost locally. Robots directives do not provide access control.

No credentials or service environment variables are required. Do not connect an automatic production deployment before publication approval. Pushing source to GitHub is separate from publishing the website.

## Publication review

The private `PUBLICATION_REVIEW.md` in the workspace root is intentionally Git-ignored. It records facts requiring review, evidence sources and excluded assets. The supplied screenshots were explicitly approved by the owner; other company internals and trial figures remain excluded. Degree completion is still stated as expected November 2026. The Sabai Code work is explicitly a prototype; OnboardHQ is not described as a production launch.

## Technical references

- [Next.js App Router setup](https://nextjs.org/docs/app/getting-started/installation)
- [Tailwind CSS with Next.js](https://tailwindcss.com/docs/installation/framework-guides/nextjs)

All npm versions are pinned, with a committed lockfile. Fonts are served from the application itself, so builds and visitors do not require Google Fonts requests.
