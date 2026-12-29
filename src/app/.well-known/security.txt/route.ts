export const dynamic = "force-static";

const SECURITY_TXT = [
  "Contact: https://x.com/Veyoph",
  "Contact: https://github.com/Veyoph/veyoph/security/advisories",
  "Expires: 2027-12-31T00:00:00.000Z",
  "Preferred-Languages: en",
  "Canonical: https://veyoph.fun/.well-known/security.txt",
  "Policy: https://veyoph.fun/docs#privacy-model",
  "",
].join("\n");

export async function GET() {
  return new Response(SECURITY_TXT, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    },
  });
}
