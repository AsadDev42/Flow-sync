export async function extractColorsFromImage(imageUrl: string): Promise<{ primary: string, secondary: string, accent: string } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "Anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }
      
      const MAX_SIZE = 100;
      let width = img.width;
      let height = img.height;
      if (width > height) {
        if (width > MAX_SIZE) {
          height *= MAX_SIZE / width;
          width = MAX_SIZE;
        }
      } else {
        if (height > MAX_SIZE) {
          width *= MAX_SIZE / height;
          height = MAX_SIZE;
        }
      }
      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(img, 0, 0, width, height);

      const imageData = ctx.getImageData(0, 0, width, height).data;
      const colorMap = new Map<string, number>();

      const step = 4 * 4; 
      for (let i = 0; i < imageData.length; i += step) {
        const r = imageData[i];
        const g = imageData[i + 1];
        const b = imageData[i + 2];
        const a = imageData[i + 3];

        if (a < 128) continue; 
        if ((r > 240 && g > 240 && b > 240) || (r < 15 && g < 15 && b < 15)) continue;

        const qR = Math.round(r / 16) * 16;
        const qG = Math.round(g / 16) * 16;
        const qB = Math.round(b / 16) * 16;
        const key = `${qR},${qG},${qB}`;
        colorMap.set(key, (colorMap.get(key) || 0) + 1);
      }

      if (colorMap.size === 0) {
        resolve(null);
        return;
      }

      const sortedColors = Array.from(colorMap.entries())
        .map(([key, count]) => {
          const [r, g, b] = key.split(',').map(Number);
          return { r, g, b, count };
        })
        .sort((a, b) => b.count - a.count);

      const primary = sortedColors[0];
      let secondary = sortedColors.length > 1 ? sortedColors[1] : primary;
      let accent = sortedColors.length > 2 ? sortedColors[2] : secondary;

      const rgbToHex = (r: number, g: number, b: number) => 
        "#" + [r, g, b].map(x => {
          const hex = Math.min(255, Math.max(0, x)).toString(16);
          return hex.length === 1 ? "0" + hex : hex;
        }).join("");

      // Generate a lighter accent if they are too similar
      const lighten = (c: {r: number, g: number, b: number}, amount: number) => ({
        r: Math.min(255, c.r + amount),
        g: Math.min(255, c.g + amount),
        b: Math.min(255, c.b + amount)
      });

      if (sortedColors.length === 1) {
        secondary = { ...lighten(primary, -30), count: 0 };
        accent = { ...lighten(primary, 40), count: 0 };
      } else if (sortedColors.length === 2) {
        accent = { ...lighten(primary, 40), count: 0 };
      }

      resolve({
        primary: rgbToHex(primary.r, primary.g, primary.b),
        secondary: rgbToHex(secondary.r, secondary.g, secondary.b),
        accent: rgbToHex(accent.r, accent.g, accent.b)
      });
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}
