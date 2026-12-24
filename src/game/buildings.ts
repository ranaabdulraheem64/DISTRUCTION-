import type { BlockBlueprint, BuildingId, MaterialKind } from './types';

interface MatStats {
  hp: number;
  mass: number;
  colors: number[];
}

export const MATERIAL_STATS: Record<MaterialKind, MatStats> = {
  concrete: { hp: 165, mass: 3.4, colors: [0x9ea2a6, 0x92969a, 0xa8abae] },
  pillar: { hp: 235, mass: 4.6, colors: [0x676d75, 0x5d636b, 0x737981] },
  brick: { hp: 115, mass: 2.3, colors: [0x9c553b, 0xa65f44, 0x8d4a33] },
  wood: { hp: 75, mass: 1.1, colors: [0x9a7551, 0x8d6947, 0xa8825b] },
  glass: { hp: 38, mass: 0.6, colors: [0x7eb3cc, 0x8dc2da, 0x6ea0b9] },
  steel: { hp: 245, mass: 4.8, colors: [0x4c5663, 0x596472, 0x3f4752] },
  roof: { hp: 95, mass: 1.8, colors: [0x5a463d, 0x664f44, 0x4b4f56] },
  barrel: { hp: 40, mass: 0.9, colors: [0xcf2f27, 0xd83b2e, 0xbd2620] },
};

class BlueprintBuilder {
  private blocks: BlockBlueprint[] = [];
  private occupied = new Set<string>();
  private nextId = 1;
  private readonly cell: number;

  constructor(cell = 2.0) {
    this.cell = cell;
  }

  private key(gx: number, gy: number, gz: number): string {
    return `${gx},${gy},${gz}`;
  }

  add(
    gx: number,
    gy: number,
    gz: number,
    material: MaterialKind,
    options?: {
      sx?: number;
      sy?: number;
      sz?: number;
      color?: number;
      hpScale?: number;
      structural?: boolean;
    }
  ): void {
    const k = this.key(gx, gy, gz);
    if (this.occupied.has(k)) {
      // Allow replacing non-barrel with barrel explicitly
      if (material === 'barrel') {
        this.blocks = this.blocks.filter((b) => !(b.gx === gx && b.gy === gy && b.gz === gz));
      } else {
        return;
      }
    }
    this.occupied.add(k);

    const meta = MATERIAL_STATS[material];
    const hash = Math.abs(Math.sin(gx * 12.9898 + gy * 78.233 + gz * 37.719) * 43758.5453);
    const color = options?.color ?? meta.colors[Math.floor(hash) % meta.colors.length];
    const scaleFactor = this.cell;
    const sx = options?.sx ?? scaleFactor * (material === 'barrel' ? 0.56 : 0.99);
    const sy = options?.sy ?? scaleFactor * (material === 'barrel' ? 0.72 : 0.99);
    const sz = options?.sz ?? scaleFactor * (material === 'barrel' ? 0.56 : 0.99);
    const hp = Math.round(meta.hp * (options?.hpScale ?? 1));

    this.blocks.push({
      id: this.nextId++,
      gx,
      gy,
      gz,
      x: gx * scaleFactor,
      y: gy * scaleFactor + sy * 0.5,
      z: gz * scaleFactor,
      sx,
      sy,
      sz,
      material,
      maxHp: hp,
      hp,
      mass: meta.mass,
      color,
      isGround: gy === 0,
      isStructural:
        options?.structural ?? (material === 'pillar' || material === 'steel' || gy === 0),
      intact: true,
      collapsed: false,
    });
  }

  replaceWithBarrel(gx: number, gy: number, gz: number): void {
    this.blocks = this.blocks.filter((b) => !(b.gx === gx && b.gy === gy && b.gz === gz));
    this.occupied.delete(this.key(gx, gy, gz));
    this.add(gx, gy, gz, 'barrel', { structural: false });
  }

  remove(gx: number, gy: number, gz: number): void {
    const k = this.key(gx, gy, gz);
    if (!this.occupied.has(k)) return;
    this.occupied.delete(k);
    this.blocks = this.blocks.filter((b) => !(b.gx === gx && b.gy === gy && b.gz === gz));
  }

  build(): BlockBlueprint[] {
    return this.blocks;
  }
}

export function buildStructure(buildingId: BuildingId): BlockBlueprint[] {
  const b = new BlueprintBuilder(2.0);

  switch (buildingId) {
    case 'house': {
      // Classic cozy brick cottage with wooden gable roof, doorway, glass windows, and barrels
      const minX = -2;
      const maxX = 2;
      const minZ = -2;
      const maxZ = 2;
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          const edgeX = x === minX || x === maxX;
          const edgeZ = z === minZ || z === maxZ;
          const corner = edgeX && edgeZ;
          if (edgeX || edgeZ) {
            for (let y = 0; y <= 2; y++) {
              if (y === 0 && z === maxZ && x === 0) continue; // doorway
              if (y === 1 && ((z === maxZ && (x === -1 || x === 1)) || (edgeX && z === 0))) {
                b.add(x, y, z, 'glass');
              } else {
                b.add(x, y, z, corner ? 'pillar' : 'brick');
              }
            }
          }
          // Floor slab/ceiling
          b.add(x, 3, z, 'wood', { color: 0x8f6b47 });
        }
      }
      // Pitched gable roof
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = -1; x <= 1; x++) {
          b.add(x, 4, z, 'roof', { color: 0x733c2e });
        }
        b.add(0, 5, z, 'roof', { color: 0x623125 });
      }
      // Chimney
      b.add(2, 4, -2, 'brick');
      b.add(2, 5, -2, 'brick');
      b.add(2, 6, -2, 'concrete');
      // Explosive barrels positioned around yard corners
      b.add(-3, 0, 2, 'barrel');
      b.add(3, 0, -1, 'barrel');
      b.add(0, 0, 0, 'barrel');
      break;
    }

    case 'duplex': {
      // Two-story suburban stucco/concrete apartment building with balconies
      for (let y = 0; y <= 5; y++) {
        const isSlab = y === 2 || y === 5;
        for (let x = -3; x <= 3; x++) {
          for (let z = -2; z <= 2; z++) {
            const edgeX = x === -3 || x === 3;
            const edgeZ = z === -2 || z === 2;
            const isCol =
              (x === -3 || x === 0 || x === 3) && (z === -2 || z === 2);
            if (isSlab) {
              b.add(x, y, z, 'concrete', { color: 0xb7b1a6 });
            } else if (edgeX || edgeZ) {
              if (isCol) {
                b.add(x, y, z, 'pillar');
              } else if ((y === 1 || y === 4) && (x === -2 || x === -1 || x === 1 || x === 2)) {
                b.add(x, y, z, edgeZ ? 'glass' : 'concrete', { color: 0xd8cfc2 });
              } else if (y === 0 && z === 2 && (x === 0 || x === -1)) {
                continue;
              } else {
                b.add(x, y, z, 'brick', { color: 0xb98a67 });
              }
            }
          }
        }
      }
      // Parapet rim
      for (let x = -3; x <= 3; x++) {
        b.add(x, 6, -2, 'concrete', { color: 0x8d8983 });
        b.add(x, 6, 2, 'concrete', { color: 0x8d8983 });
      }
      // AC unit on roof
      b.add(-1, 6, 0, 'steel');
      b.add(1, 6, 0, 'steel');
      // Barrels for structural chain blast
      b.add(-2, 0, 1, 'barrel');
      b.add(2, 0, 1, 'barrel');
      b.add(0, 3, 0, 'barrel');
      b.add(4, 0, 2, 'barrel');
      break;
    }

    case 'factory': {
      // Wide industrial warehouse with steel frame, sawtooth roof, smokestack, and volatile fuel bay
      for (let x = -5; x <= 5; x++) {
        for (let z = -3; z <= 3; z++) {
          const edgeX = x === -5 || x === 5;
          const edgeZ = z === -3 || z === 3;
          const frame = (x === -5 || x === -2 || x === 2 || x === 5) && (z === -3 || z === 3);
          for (let y = 0; y <= 3; y++) {
            if (frame) {
              b.add(x, y, z, 'steel');
            } else if (edgeX || edgeZ) {
              if (y === 2 && edgeZ && Math.abs(x) % 2 === 1) {
                b.add(x, y, z, 'glass');
              } else if (y <= 1 && z === 3 && Math.abs(x) <= 1) {
                continue; // loading bay door
              } else {
                b.add(x, y, z, 'concrete', { color: 0x898f94 });
              }
            }
          }
          // Corrugated steel roof
          b.add(x, 4, z, 'roof', { color: x % 3 === 0 ? 0x525b66 : 0x626c78 });
          if (x % 3 === 0) {
            b.add(x, 5, z, 'roof', { color: 0x454e58 });
          }
        }
      }
      // Tall industrial smokestack
      for (let y = 0; y <= 10; y++) {
        const sx = 5;
        const sz = -4;
        b.add(sx, y, sz, y >= 8 ? 'brick' : 'concrete', {
          color: y === 9 ? 0xc8402e : y >= 8 ? 0x9b9fa4 : 0x767c82,
        });
      }
      // Fuel depot barrels inside and beside bay
      b.add(-3, 0, 1, 'barrel');
      b.add(-2, 0, 1, 'barrel');
      b.add(3, 0, 0, 'barrel');
      b.add(0, 0, -1, 'barrel');
      b.add(4, 0, 3, 'barrel');
      break;
    }

    case 'mall': {
      // Grand shopping mall with open glass atrium, twin wings, and rooftop skylight
      for (let y = 0; y <= 5; y++) {
        const isFloor = y === 2 || y === 5;
        for (let x = -5; x <= 5; x++) {
          for (let z = -3; z <= 3; z++) {
            const edgeX = x === -5 || x === 5;
            const edgeZ = z === -3 || z === 3;
            const atriumHole = y === 2 && Math.abs(x) <= 1 && Math.abs(z) <= 1;
            const pillar =
              ((x === -5 || x === -2 || x === 2 || x === 5) && (z === -3 || z === 3)) ||
              ((x === -2 || x === 2) && z === 0);
            if (isFloor && !atriumHole) {
              b.add(x, y, z, y === 5 && Math.abs(x) <= 2 && Math.abs(z) <= 1 ? 'glass' : 'concrete', {
                color: 0xd0c8bc,
              });
            } else if (pillar && !isFloor) {
              b.add(x, y, z, 'pillar');
            } else if (edgeX || edgeZ) {
              if (pillar) {
                b.add(x, y, z, 'pillar');
              } else if (edgeZ && Math.abs(x) <= 2 && y <= 4) {
                b.add(x, y, z, 'glass');
              } else if ((y === 1 || y === 4) && edgeX && Math.abs(z) <= 1) {
                b.add(x, y, z, 'glass');
              } else {
                b.add(x, y, z, 'concrete', { color: y <= 2 ? 0xc2b9ab : 0xdfd7ca });
              }
            }
          }
        }
      }
      // Entrance canopy anchored to front steel columns
      for (let x = -2; x <= 2; x++) {
        b.add(x, 2, 4, 'steel', { color: 0xe08e26 });
      }
      b.add(-2, 0, 4, 'steel', { color: 0x525b66 });
      b.add(-2, 1, 4, 'steel', { color: 0x525b66 });
      b.add(2, 0, 4, 'steel', { color: 0x525b66 });
      b.add(2, 1, 4, 'steel', { color: 0x525b66 });
      // Rooftop sign pylon anchored to concrete parapet
      for (let x = -2; x <= 2; x++) {
        b.add(x, 6, 3, 'steel', { color: 0xd97706 });
      }
      // Interior barrels placed directly on solid ground floor & 2nd floor slabs
      b.add(-3, 0, 0, 'barrel');
      b.add(3, 0, 0, 'barrel');
      b.add(0, 0, 0, 'barrel');
      b.add(-3, 3, 2, 'barrel');
      b.add(3, 3, -2, 'barrel');
      break;
    }

    case 'skyscraper': {
      // Towering steel-and-glass office skyscraper with concrete core & setback crown
      for (let y = 0; y <= 13; y++) {
        const half = y >= 11 ? 2 : 3;
        const isSlab = (y % 3 === 0 && y > 0) || y === 13;
        for (let x = -half; x <= half; x++) {
          for (let z = -half; z <= half; z++) {
            const edgeX = Math.abs(x) === half;
            const edgeZ = Math.abs(z) === half;
            const corner = edgeX && edgeZ;
            const core = Math.abs(x) <= 0 && Math.abs(z) <= 0;
            if (core && y <= 13) {
              b.add(x, y, z, 'pillar');
            } else if (isSlab) {
              b.add(x, y, z, 'concrete', { color: 0x9aa3ad });
            } else if (edgeX || edgeZ) {
              if (corner) {
                b.add(x, y, z, 'steel');
              } else if (y === 0 && edgeZ && x === 0) {
                continue;
              } else {
                b.add(x, y, z, 'glass', { hpScale: 1.15 });
              }
            }
          }
        }
      }
      // Spire antenna
      b.add(0, 14, 0, 'steel');
      b.add(0, 15, 0, 'steel');
      b.add(0, 16, 0, 'steel', { color: 0xd94626 });
      // Strategic structural barrels
      b.add(-2, 0, 2, 'barrel');
      b.add(2, 0, 2, 'barrel');
      b.add(-2, 4, -2, 'barrel');
      b.add(2, 7, 2, 'barrel');
      break;
    }

    case 'bridge': {
      // Elevated steel truss harbor bridge with twin concrete piers and road deck
      for (let x = -8; x <= 8; x++) {
        const isPierX = x === -4 || x === 4;
        if (isPierX) {
          for (let y = 0; y <= 4; y++) {
            b.add(x, y, -2, 'pillar');
            b.add(x, y, 2, 'pillar');
            if (y <= 3) {
              b.add(x, y, 0, 'pillar');
            }
          }
        }
        // End abutments
        if (x === -8 || x === 8) {
          for (let y = 0; y <= 4; y++) {
            for (let z = -2; z <= 2; z++) {
              b.add(x, y, z, 'concrete', { color: 0x80848a });
            }
          }
        }
        // Road deck at y=5
        for (let z = -2; z <= 2; z++) {
          b.add(x, 5, z, z === 0 ? 'concrete' : 'steel', {
            color: z === 0 ? 0x454950 : 0x626973,
          });
        }
        // Overhead steel truss arches between piers
        if (Math.abs(x) <= 6) {
          const archH = Math.abs(x) <= 2 ? 8 : Math.abs(x) <= 4 ? 7 : 6;
          for (let y = 6; y <= archH; y++) {
            if (x % 2 === 0 || y === archH) {
              b.add(x, y, -2, 'steel', { color: 0xb94a29 });
              b.add(x, y, 2, 'steel', { color: 0xb94a29 });
            }
          }
          if (x % 2 === 0 && Math.abs(x) <= 4) {
            b.add(x, archH, -1, 'steel', { color: 0xb94a29 });
            b.add(x, archH, 0, 'steel', { color: 0xb94a29 });
            b.add(x, archH, 1, 'steel', { color: 0xb94a29 });
          }
        }
      }
      // Barrels on deck & pier bases
      b.add(-4, 0, 1, 'barrel');
      b.add(4, 0, -1, 'barrel');
      b.add(0, 6, 0, 'barrel');
      b.add(-2, 6, 0, 'barrel');
      b.add(2, 6, 0, 'barrel');
      break;
    }

    case 'towers': {
      // Twin interconnected radio/office towers with skybridge
      const centers = [-4, 4];
      for (const cx of centers) {
        for (let y = 0; y <= 12; y++) {
          const isSlab = y % 3 === 0 && y > 0;
          for (let dx = -2; dx <= 2; dx++) {
            for (let dz = -2; dz <= 2; dz++) {
              const x = cx + dx;
              const edgeX = Math.abs(dx) === 2;
              const edgeZ = Math.abs(dz) === 2;
              const corner = edgeX && edgeZ;
              if (isSlab) {
                b.add(x, y, dz, 'concrete', { color: 0x9aa0a6 });
              } else if (edgeX || edgeZ) {
                b.add(x, y, dz, corner ? 'steel' : y % 2 === 0 ? 'concrete' : 'glass');
              }
            }
          }
        }
        // Antenna tip
        b.add(cx, 13, 0, 'steel', { color: 0xc2410c });
        b.add(cx, 14, 0, 'steel', { color: 0xef4444 });
        b.add(cx, 0, 0, 'barrel');
        b.add(cx, 4, 0, 'barrel');
      }
      // Skybridge connecting both towers at y=7 and y=8
      for (let x = -1; x <= 1; x++) {
        b.add(x, 7, -1, 'steel');
        b.add(x, 7, 0, 'concrete');
        b.add(x, 7, 1, 'steel');
        b.add(x, 8, -1, 'glass');
        b.add(x, 8, 1, 'glass');
        b.add(x, 9, -1, 'steel');
        b.add(x, 9, 0, 'steel');
        b.add(x, 9, 1, 'steel');
      }
      b.add(0, 8, 0, 'barrel');
      break;
    }

    case 'citadel': {
      // Massive boss fortress mega-structure: armored base, twin flanking bunkers, central citadel spire
      // Armored plinth
      for (let x = -6; x <= 6; x++) {
        for (let z = -4; z <= 4; z++) {
          const edge = Math.abs(x) === 6 || Math.abs(z) === 4;
          const pillar = (Math.abs(x) === 6 || Math.abs(x) === 2) && (Math.abs(z) === 4 || Math.abs(z) === 0);
          if (edge || pillar) {
            for (let y = 0; y <= 3; y++) {
              b.add(x, y, z, pillar ? 'pillar' : 'concrete', { color: 0x6f757c, hpScale: 1.15 });
            }
          }
          b.add(x, 4, z, 'concrete', { color: 0x8b9096 });
        }
      }
      // Flanking bastions
      for (const sx of [-5, 5]) {
        for (let y = 5; y <= 8; y++) {
          for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -2; dz <= 2; dz++) {
              const edge = Math.abs(dx) === 1 || Math.abs(dz) === 2;
              if (edge || y === 8) {
                b.add(sx + dx, y, dz, y === 8 ? 'steel' : 'brick', { color: 0x7b564a });
              }
            }
          }
        }
      }
      // Central mega-tower
      for (let y = 5; y <= 14; y++) {
        const half = y >= 12 ? 2 : 3;
        const isSlab = y % 3 === 0 || y === 14;
        for (let x = -half; x <= half; x++) {
          for (let z = -half; z <= half; z++) {
            const edgeX = Math.abs(x) === half;
            const edgeZ = Math.abs(z) === half;
            const corner = edgeX && edgeZ;
            const core = x === 0 && z === 0;
            if (core) {
              b.add(x, y, z, 'pillar');
            } else if (isSlab) {
              b.add(x, y, z, 'concrete', { color: 0x838b94 });
            } else if (edgeX || edgeZ) {
              b.add(x, y, z, corner ? 'steel' : y >= 10 ? 'glass' : 'pillar', {
                hpScale: y >= 10 ? 1.1 : 1.0,
              });
            }
          }
        }
      }
      // Continue core column down through armored plinth so upper core is grounded
      for (let y = 0; y <= 4; y++) {
        b.add(0, y, 0, 'pillar');
      }
      // Crown spire
      b.add(0, 15, 0, 'steel', { color: 0xd97706 });
      b.add(0, 16, 0, 'steel', { color: 0xdc2626 });
      // Chain barrels scattered across tiers
      b.add(-4, 0, 2, 'barrel');
      b.add(4, 0, 2, 'barrel');
      b.add(0, 0, 2, 'barrel');
      b.add(-4, 5, 0, 'barrel');
      b.add(4, 5, 0, 'barrel');
      b.add(0, 6, 0, 'barrel');
      b.add(0, 10, 0, 'barrel');
      break;
    }
  }

  return b.build();
}
