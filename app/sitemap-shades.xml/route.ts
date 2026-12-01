
import { getShadePageColors } from '@/lib/color-cache.server';

const baseUrl = 'https://www.whycolors.com';

export async function GET() {
  try {
    const colors = getShadePageColors();

    console.log(`Generating shades sitemap with ${colors.length} entries`);

    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">

  ${colors.map((hex) => {
    const color = hex.toLowerCase();

    return `
  <url>
    <loc>${baseUrl}/shades/${color}</loc>
    <image:image>
      <image:loc>${baseUrl}/api/og/shades?hex=${color}</image:loc>
    </image:image>
  </url>`;
  }).join('')}

</urlset>`;

    return new Response(sitemap, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });

  } catch (error) {
    console.error('Error generating shades sitemap:', error);

    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
</urlset>`;

    return new Response(sitemap, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }
}
