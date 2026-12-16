import { spotsOf } from "../world";
import type { Frame } from "./frame";
import { LandRenderer } from "./land";
import { SeabedRenderer } from "./seabed";
import { terrainView, type TerrainBackend, type TerrainView } from "./terrainBackend";

export interface TerrainChunk {
  land: LandRenderer;
  bed: SeabedRenderer;
}

/** Canvas-адаптер: резидентна только активная подлокация, соседние не собираются. */
export class AquatoryStream implements TerrainBackend<Frame, TerrainChunk> {
  readonly kind = "canvas2d" as const;
  view: TerrainView | null = null;
  private terrain: TerrainChunk | null = null;
  private key = "";

  get residentIds() {
    return this.terrain && this.view ? [spotsOf(this.view.spot.loc).findIndex((spot) => spot.id === this.view!.spot.id)] : [];
  }

  update(f: Frame, left: number, width: number, _direction: number) {
    const view = terrainView(f.spot, left, width);
    const key = `${f.spot.id}|${f.W}|${f.H}|${f.e.season}|${f.atmo.snowCover > 0.18}|${f.quality}`;
    if (key !== this.key) {
      this.dispose();
      this.terrain = { land: new LandRenderer(), bed: new SeabedRenderer() };
      this.terrain.land.build(f);
      this.terrain.bed.build(f);
      this.key = key;
    }
    this.view = view;
  }

  draw(f: Frame, draw: (terrain: TerrainChunk, frame: Frame) => void) {
    if (!this.terrain || this.view?.spot.id !== f.spot.id) return;
    draw(this.terrain, f);
  }

  rocks(): [number, number][] {
    return (this.terrain?.land.seaRocks ?? []).slice(0, 4).map((rock) => [rock.x, rock.y - rock.h]);
  }

  dispose() {
    this.terrain = null;
    this.view = null;
    this.key = "";
  }
}
