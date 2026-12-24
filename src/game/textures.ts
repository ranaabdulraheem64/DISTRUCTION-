import * as THREE from 'three';

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createGroundTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const [canvas, ctx] = makeCanvas(512);
  ctx.fillStyle = '#5c5b57';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concrete/asphalt aggregate speckle
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 74 + Math.floor(Math.random() * 38);
    ctx.fillStyle = `rgb(${v},${v - 1},${v - 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Expansion joint grid
  ctx.strokeStyle = 'rgba(26, 26, 24, 0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Subtle light bevel next to joints
  ctx.strokeStyle = 'rgba(210, 206, 195, 0.12)';
  ctx.lineWidth = 2;
  for (let i = 2; i < 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(22, 22);
  map.anisotropy = maxAnisotropy;

  const [bCanvas, bCtx] = makeCanvas(256);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3000; i++) {
    const v = 90 + Math.floor(Math.random() * 80);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(22, 22);

  return { map, bumpMap };
}

export function createHazardPadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512);
  ctx.fillStyle = '#6f6e68';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concrete mottling
  for (let i = 0; i < 4000; i++) {
    const v = 95 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.45)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }

  // Painted yellow/black demolition perimeter stripes on all 4 edges
  const stripe = 22;
  ctx.save();
  ctx.fillStyle = '#d99a1e';
  ctx.fillRect(0, 0, 512, stripe);
  ctx.fillRect(0, 512 - stripe, 512, stripe);
  ctx.fillRect(0, 0, stripe, 512);
  ctx.fillRect(512 - stripe, 0, stripe, 512);

  ctx.fillStyle = '#202226';
  for (let i = -512; i < 1024; i += 36) {
    // Top edge
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 18, 0);
    ctx.lineTo(i + 2, stripe);
    ctx.lineTo(i - 16, stripe);
    ctx.fill();
    // Bottom edge
    ctx.beginPath();
    ctx.moveTo(i, 512 - stripe);
    ctx.lineTo(i + 18, 512 - stripe);
    ctx.lineTo(i + 2, 512);
    ctx.lineTo(i - 16, 512);
    ctx.fill();
    // Left edge
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(stripe, i - 14);
    ctx.lineTo(stripe, i + 4);
    ctx.lineTo(0, i + 18);
    ctx.fill();
    // Right edge
    ctx.beginPath();
    ctx.moveTo(512 - stripe, i);
    ctx.lineTo(512, i - 14);
    ctx.lineTo(512, i + 4);
    ctx.lineTo(512 - stripe, i + 18);
    ctx.fill();
  }
  ctx.restore();

  // Inner concrete slab grid
  ctx.strokeStyle = 'rgba(30, 30, 28, 0.25)';
  ctx.lineWidth = 2;
  for (let i = 64; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, stripe);
    ctx.lineTo(i, 512 - stripe);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(stripe, i);
    ctx.lineTo(512 - stripe, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBlockAlbedoTexture(
  kind: 'concrete' | 'brick' | 'wood' | 'steel' | 'glass' | 'barrel' | 'skyline',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(kind === 'skyline' ? 256 : 128);

  if (kind === 'brick') {
    // Warm mortar base + neutral light-gray brick albedo (tinted by per-instance color!)
    ctx.fillStyle = '#9a958e';
    ctx.fillRect(0, 0, 128, 128);
    for (let row = 0; row < 4; row++) {
      const y = row * 32 + 3;
      const offset = row % 2 === 0 ? 0 : 28;
      for (let col = -1; col < 3; col++) {
        const shade = 218 + Math.floor((Math.sin(row * 13 + col * 7) * 0.5 + 0.5) * 32);
        ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
        ctx.fillRect(col * 60 + offset + 3, y, 54, 26);
      }
    }
  } else if (kind === 'wood') {
    ctx.fillStyle = '#dcd4c8';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 2) {
      const v = 205 + Math.floor(Math.sin(y * 0.42) * 18 + Math.random() * 14);
      ctx.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
      ctx.fillRect(0, y, 128, 2);
    }
    ctx.fillStyle = 'rgba(60, 48, 36, 0.32)';
    for (let y = 32; y < 128; y += 32) {
      ctx.fillRect(0, y - 1, 128, 2);
    }
  } else if (kind === 'steel') {
    ctx.fillStyle = '#d4d8dc';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(40, 44, 52, 0.45)';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 120, 120);
    // diagonal truss cross-rib
    ctx.strokeStyle = 'rgba(40, 44, 52, 0.16)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(8, 8);
    ctx.lineTo(120, 120);
    ctx.moveTo(120, 8);
    ctx.lineTo(8, 120);
    ctx.stroke();
    ctx.fillStyle = '#f2f4f7';
    for (const x of [14, 64, 114]) {
      for (const y of [14, 64, 114]) {
        if (x === 64 && y === 64) continue;
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'glass') {
    const grad = ctx.createLinearGradient(0, 0, 128, 128);
    grad.addColorStop(0, '#eef7fb');
    grad.addColorStop(0.5, '#cde4f0');
    grad.addColorStop(1, '#e8f3f8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    // dark anodized aluminum mullion frame
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 120, 120);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 4);
    ctx.lineTo(64, 124);
    ctx.moveTo(4, 64);
    ctx.lineTo(124, 64);
    ctx.stroke();
    // diagonal specular glint
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(18, 110);
    ctx.lineTo(54, 18);
    ctx.stroke();
  } else if (kind === 'barrel') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 128);
    // Top & bottom metal ribs + center caution stripe
    ctx.fillStyle = '#3a3432';
    ctx.fillRect(0, 18, 128, 8);
    ctx.fillRect(0, 102, 128, 8);
    ctx.fillStyle = '#f5b700';
    ctx.fillRect(0, 52, 128, 24);
    ctx.fillStyle = '#1f1d1b';
    for (let x = -32; x < 160; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, 52);
      ctx.lineTo(x + 13, 52);
      ctx.lineTo(x + 3, 76);
      ctx.lineTo(x - 10, 76);
      ctx.fill();
    }
  } else if (kind === 'skyline') {
    ctx.fillStyle = '#6c7580';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 12; y < 248; y += 18) {
      for (let x = 10; x < 246; x += 18) {
        const lit = Math.sin(x * 12.7 + y * 31.3) > 0.35;
        ctx.fillStyle = lit ? 'rgba(235, 224, 198, 0.38)' : 'rgba(42, 48, 56, 0.42)';
        ctx.fillRect(x, y, 10, 11);
      }
    }
  } else {
    // Concrete panel with subtle formwork border & tie holes
    ctx.fillStyle = '#e5e3de';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 850; i++) {
      const v = 205 + Math.floor(Math.random() * 38);
      ctx.fillStyle = `rgb(${v},${v - 1},${v - 3})`;
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
    ctx.strokeStyle = 'rgba(70, 72, 76, 0.34)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 124);
    ctx.fillStyle = 'rgba(55, 58, 62, 0.42)';
    for (const [x, y] of [
      [18, 18],
      [110, 18],
      [18, 110],
      [110, 110],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  if (kind === 'skyline') {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  return tex;
}

export function createBlockBumpTexture(kind: 'concrete' | 'brick' | 'wood' | 'steel'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  if (kind === 'brick') {
    ctx.fillStyle = '#555555';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#b4b4b4';
    for (let row = 0; row < 4; row++) {
      const y = row * 32 + 3;
      const offset = row % 2 === 0 ? 0 : 28;
      for (let col = -1; col < 3; col++) {
        ctx.fillRect(col * 60 + offset + 3, y, 54, 26);
      }
    }
  } else if (kind === 'wood') {
    for (let y = 0; y < 128; y += 2) {
      const v = 100 + Math.floor(Math.sin(y * 0.45) * 20 + Math.random() * 18);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, 128, 2);
    }
    ctx.strokeStyle = '#525252';
    ctx.lineWidth = 2;
    for (let y = 32; y < 128; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y);
      ctx.stroke();
    }
  } else if (kind === 'steel') {
    ctx.fillStyle = '#929292';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#565656';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 120, 120);
    // rivets
    ctx.fillStyle = '#cfcfcf';
    const pts = [14, 64, 114];
    for (const x of pts) {
      for (const y of pts) {
        if (x === 64 && y === 64) continue;
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Concrete speckles + subtle formwork seam
    for (let i = 0; i < 1600; i++) {
      const v = 95 + Math.floor(Math.random() * 70);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
    ctx.strokeStyle = '#606060';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 124, 124);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128);
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10, 10, 12, 0.52)');
  grad.addColorStop(0.55, 'rgba(10, 10, 12, 0.22)');
  grad.addColorStop(1, 'rgba(10, 10, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}
