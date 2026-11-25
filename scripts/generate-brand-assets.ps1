# Gera os assets de marca a partir da logo original (fora do bundle do app).
# Uso (Windows PowerShell): powershell -ExecutionPolicy Bypass -File scripts/generate-brand-assets.ps1
# Requer apenas System.Drawing (.NET do Windows). Nenhuma dependência npm.
#
# Saídas:
#   public/brand/arisba-logo.png      logo completa, margens transparentes cortadas, 600 px de largura
#   public/icons/icon-192.png         folha da marca sobre fundo branco (sem alfa: iOS pinta alfa de preto)
#   public/icons/icon-512.png
#   public/icons/icon-512-maskable.png  folha menor, dentro da área segura de 80%
#   public/icons/apple-touch-icon.png   180x180

param(
  [string]$Source = (Join-Path $PSScriptRoot "..\arisba logo.png")
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

public static class BrandAssets {
  // Caixa dos pixels visíveis (alfa > limiar) dentro de [0, maxX).
  public static Rectangle OpaqueBounds(Bitmap bmp, int maxX, int alphaThreshold) {
    var rect = new Rectangle(0, 0, bmp.Width, bmp.Height);
    var data = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    int stride = data.Stride;
    byte[] buf = new byte[stride * bmp.Height];
    System.Runtime.InteropServices.Marshal.Copy(data.Scan0, buf, 0, buf.Length);
    bmp.UnlockBits(data);
    int minX = int.MaxValue, minY = int.MaxValue, maxXf = -1, maxY = -1;
    int limit = Math.Min(maxX, bmp.Width);
    for (int y = 0; y < bmp.Height; y++) {
      int row = y * stride;
      for (int x = 0; x < limit; x++) {
        if (buf[row + x * 4 + 3] > alphaThreshold) {
          if (x < minX) minX = x;
          if (x > maxXf) maxXf = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxXf < 0) throw new Exception("Imagem sem pixels visíveis");
    return Rectangle.FromLTRB(minX, minY, maxXf + 1, maxY + 1);
  }

  static Graphics HighQuality(Bitmap target) {
    var g = Graphics.FromImage(target);
    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
    g.SmoothingMode = SmoothingMode.HighQuality;
    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
    g.CompositingQuality = CompositingQuality.HighQuality;
    return g;
  }

  // Recorte redimensionado mantendo transparência.
  public static void SaveResized(Bitmap src, Rectangle crop, int width, string path) {
    int height = (int)Math.Round(crop.Height * (double)width / crop.Width);
    using (var target = new Bitmap(width, height, PixelFormat.Format32bppArgb))
    using (var g = HighQuality(target)) {
      g.Clear(Color.Transparent);
      g.DrawImage(src, new Rectangle(0, 0, width, height), crop, GraphicsUnit.Pixel);
      target.Save(path, ImageFormat.Png);
    }
  }

  // Ícone quadrado opaco: recorte centralizado ocupando `scale` do lado, fundo sólido.
  public static void SaveIcon(Bitmap src, Rectangle crop, int size, double scale, Color background, string path) {
    using (var target = new Bitmap(size, size, PixelFormat.Format24bppRgb))
    using (var g = HighQuality(target)) {
      g.Clear(background);
      double box = size * scale;
      double ratio = Math.Min(box / crop.Width, box / crop.Height);
      int w = (int)Math.Round(crop.Width * ratio);
      int h = (int)Math.Round(crop.Height * ratio);
      var dest = new Rectangle((size - w) / 2, (size - h) / 2, w, h);
      g.DrawImage(src, dest, crop, GraphicsUnit.Pixel);
      target.Save(path, ImageFormat.Png);
    }
  }
}
"@

$root = Resolve-Path (Join-Path $PSScriptRoot "..")
$brandDir = Join-Path $root "public\brand"
$iconDir = Join-Path $root "public\icons"
New-Item -ItemType Directory -Force $brandDir | Out-Null
New-Item -ItemType Directory -Force $iconDir | Out-Null

$src = [System.Drawing.Bitmap]::FromFile((Resolve-Path $Source))
try {
  # Logo completa sem margens transparentes.
  $full = [BrandAssets]::OpaqueBounds($src, $src.Width, 8)
  [BrandAssets]::SaveResized($src, $full, 600, (Join-Path $brandDir "arisba-logo.png"))

  # Só a folha (símbolo): à esquerda do "r" de "risba" (~35% da largura).
  $leaf = [BrandAssets]::OpaqueBounds($src, [int]($src.Width * 0.345), 8)
  $white = [System.Drawing.Color]::White
  [BrandAssets]::SaveIcon($src, $leaf, 192, 0.84, $white, (Join-Path $iconDir "icon-192.png"))
  [BrandAssets]::SaveIcon($src, $leaf, 512, 0.84, $white, (Join-Path $iconDir "icon-512.png"))
  [BrandAssets]::SaveIcon($src, $leaf, 512, 0.66, $white, (Join-Path $iconDir "icon-512-maskable.png"))
  [BrandAssets]::SaveIcon($src, $leaf, 180, 0.80, $white, (Join-Path $iconDir "apple-touch-icon.png"))

  "Logo completa: $($full.Width)x$($full.Height) em ($($full.X),$($full.Y))"
  "Folha: $($leaf.Width)x$($leaf.Height) em ($($leaf.X),$($leaf.Y))"
} finally {
  $src.Dispose()
}

Get-ChildItem $brandDir, $iconDir -Filter *.png | ForEach-Object { "{0,-28} {1,8} bytes" -f $_.Name, $_.Length }
