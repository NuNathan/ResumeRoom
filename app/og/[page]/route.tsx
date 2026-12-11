import { OG_TITLES, renderOg } from "@/lib/og";

/*
 * Each public page's link preview, at a fixed address (/og/templates and so on) that its metadata
 * can name. An opengraph-image file wouldn't do: in a route group its address gets a hash, and a
 * page that sets its own openGraph hides the file anyway.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const title = OG_TITLES[page];
  if (!title) return new Response("Not found", { status: 404 });
  return renderOg(title);
}
