import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

export type BoardTextureStyle = 'wood' | 'birdseye';

export function createBoardTexture(style: BoardTextureStyle, baseColor: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível criar a textura do tabuleiro.');

  context.fillStyle = baseColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const sheen = context.createLinearGradient(0, 0, 0, canvas.height);
  sheen.addColorStop(0, 'rgba(255, 244, 218, 0.13)');
  sheen.addColorStop(.5, 'rgba(255, 244, 218, 0.015)');
  sheen.addColorStop(1, 'rgba(35, 19, 11, 0.12)');
  context.fillStyle = sheen;
  context.fillRect(0, 0, canvas.width, canvas.height);

  for (let line = 0; line < 62; line += 1) {
    const y = line * 4.25;
    context.beginPath();
    context.moveTo(0, y);
    for (let x = 0; x <= canvas.width; x += 8) {
      context.lineTo(x, y + Math.sin(x / 34 + line * .63) * 2.1 + Math.sin(x / 13 + line) * .65);
    }
    context.strokeStyle = line % 3 === 0 ? 'rgba(255, 244, 222, 0.11)' : 'rgba(46, 25, 12, 0.075)';
    context.lineWidth = line % 5 === 0 ? 1.35 : .65;
    context.stroke();
  }

  if (style === 'birdseye') {
    for (let row = 0; row < 4; row += 1) for (let column = 0; column < 4; column += 1) {
      const x = 30 + column * 65 + (row % 2) * 10;
      const y = 28 + row * 67;
      context.beginPath();
      context.ellipse(x, y, 5.5, 2.2, -.12, 0, Math.PI * 2);
      context.ellipse(x, y, 2.4, .9, -.12, 0, Math.PI * 2);
      context.strokeStyle = 'rgba(61, 39, 21, 0.24)';
      context.lineWidth = .8;
      context.stroke();
      context.beginPath();
      context.ellipse(x + 1.2, y - .55, 7.5, 3.1, -.12, .1, Math.PI * 1.55);
      context.strokeStyle = 'rgba(255, 247, 224, 0.19)';
      context.stroke();
    }
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function createZebraEdgeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível criar o acabamento da borda.');

  context.fillStyle = '#e4d9c4';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#292522';
  context.lineWidth = 8;
  for (let offset = -128; offset < 256; offset += 18) {
    context.beginPath();
    context.moveTo(offset, 0);
    context.lineTo(offset + 128, 128);
    context.stroke();
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
