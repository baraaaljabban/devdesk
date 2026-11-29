const fs = require('fs');
const path = require('path');

const TRANSCODED = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.bmp', '.webp']);

module.exports = function createWallpaper({ run, cached }) {
  const info = cached(60_000, async () => {
    const ps = [
      "$w = (Get-ItemProperty 'HKCU:\\Control Panel\\Desktop').WallPaper",
      "$c = (Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\DesktopSpotlight\\Creatives' -ErrorAction SilentlyContinue).Creatives",
      '[pscustomobject]@{ wallpaper = $w; creatives = $c } | ConvertTo-Json -Compress',
    ].join('; ');
    const out = await run('powershell.exe', ['-NoProfile', '-Command', ps], 10000);
    if (!out) throw new Error('registry read failed');
    const raw = JSON.parse(out);

    let file = raw.wallpaper && fs.existsSync(raw.wallpaper) && IMAGE_EXT.has(path.extname(raw.wallpaper).toLowerCase()) ? raw.wallpaper : null;
    if (!file && fs.existsSync(TRANSCODED)) file = TRANSCODED;
    if (!file) return { available: false };

    let meta = null;
    try {
      const creatives = JSON.parse(raw.creatives || '[]');
      const match = creatives.find((c) => c.ad && c.ad.landscapeImage && c.ad.landscapeImage.asset && c.ad.landscapeImage.asset.toLowerCase() === file.toLowerCase());
      if (match) {
        const ad = match.ad;
        const lines = String(ad.iconHoverText || '').split(/\r?\n/);
        const link = String(ad.ctaUri || '').replace(/^microsoft-edge:/, '');
        meta = {
          title: ad.title || '',
          place: lines[0] || '',
          copyright: ad.copyright || lines[1] || '',
          link: /^https:\/\//.test(link) ? link : null,
        };
      }
    } catch {}

    const version = fs.statSync(file).mtimeMs.toString(36) + path.basename(file).length.toString(36) + Buffer.from(path.basename(file)).toString('hex').slice(-12);
    return { available: true, file, version, meta };
  });

  async function serveImage(res) {
    const w = await info().catch(() => null);
    if (!w || !w.available) { res.writeHead(404); return res.end(); }
    const ext = path.extname(w.file).toLowerCase();
    const type = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.bmp' ? 'image/bmp' : 'image/jpeg';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' });
    fs.createReadStream(w.file).pipe(res);
  }

  async function summary() {
    const w = await info().catch(() => null);
    if (!w || !w.available) return { available: false };
    return { available: true, version: w.version, meta: w.meta };
  }

  return { summary, serveImage };
};
