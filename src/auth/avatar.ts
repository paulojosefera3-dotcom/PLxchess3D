const MAX_INPUT_BYTES = 12 * 1024 * 1024;
const MAX_AVATAR_DATA_URL_LENGTH = 190_000;

export async function optimizeAvatar(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Escolha uma imagem PNG, JPEG ou WebP.');
  if (file.size > MAX_INPUT_BYTES) throw new Error('A imagem deve ter no máximo 12 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Não foi possível preparar a imagem neste navegador.');
    const crop = Math.min(bitmap.width, bitmap.height);
    for (const edge of [320, 288, 256]) {
      canvas.width = edge;
      canvas.height = edge;
      context.clearRect(0, 0, edge, edge);
      context.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, edge, edge);
      for (const quality of [0.84, 0.74, 0.64]) {
        const optimized = canvas.toDataURL('image/webp', quality);
        if (optimized.length <= MAX_AVATAR_DATA_URL_LENGTH) return optimized;
      }
    }
    throw new Error('A foto ficou grande demais. Escolha outra imagem com menos detalhes.');
  } finally { bitmap.close(); }
}
