import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  OnDestroy,
  inject,
  effect,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import * as Cesium from 'cesium';
import { GlobeService } from './globe.service';
import { AnomalyRendererService } from '../anomalies/anomaly-renderer.service';
import { DataService } from '../core/data.service';
import { StateService, LensType } from '../core/state.service';
import { Anomaly, ShippingRoute } from '../anomalies/anomaly.model';

@Component({
  selector: 'app-globe',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div #globeContainer class="globe-container"></div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
      position: absolute;
      inset: 0;
    }

    .globe-container {
      width: 100%;
      height: 100%;
    }

    :host ::ng-deep .cesium-widget canvas {
      width: 100%;
      height: 100%;
    }
  `],
})
export class GlobeComponent implements AfterViewInit, OnDestroy {
  @ViewChild('globeContainer', { static: true }) containerRef!: ElementRef<HTMLDivElement>;

  private globeService = inject(GlobeService);
  private renderer = inject(AnomalyRendererService);
  private dataService = inject(DataService);
  private stateService = inject(StateService);

  private viewer: Cesium.Viewer | null = null;
  private handler: Cesium.ScreenSpaceEventHandler | null = null;
  private anomalies: Anomaly[] = [];
  private routes: ShippingRoute[] = [];

  constructor() {
    // React to lens changes
    effect(() => {
      const activeLens = this.stateService.activeLens();
      this.updateVisualization(activeLens);
    });

    // React to selection changes for dimming
    effect(() => {
      const selected = this.stateService.selectedAnomaly();
      this.renderer.selectAnomaly(selected?.id ?? null);
    });
  }

  ngAfterViewInit(): void {
    this.initializeGlobe();
    this.loadData();
  }

  private initializeGlobe(): void {
    this.viewer = this.globeService.initialize(this.containerRef.nativeElement);
    this.renderer.setViewer(this.viewer);
    this.setupInteractions();
  }

  private loadData(): void {
    this.dataService.getAnomalies().subscribe({
      next: (anomalies) => {
        this.anomalies = anomalies;
        this.updateVisualization(this.stateService.activeLens());
      },
      error: (err) => console.error('Failed to load anomalies:', err)
    });

    this.dataService.getShippingRoutes().subscribe({
      next: (routes) => {
        this.routes = routes;
        this.updateVisualization(this.stateService.activeLens());
      },
      error: (err) => console.error('Failed to load routes:', err)
    });
  }

  private updateVisualization(activeLens: LensType): void {
    const showShipping = activeLens === 'shipping';
    const showAgriculture = activeLens === 'agriculture';
    
    // Show shipping routes only for shipping lens
    this.renderer.renderRoutes(this.routes, showShipping);
    
    // Filter anomalies by domain based on active lens
    if (activeLens === 'none') {
      this.renderer.renderAnomalies([], false);
    } else if (activeLens === 'shipping') {
      const shippingAnomalies = this.anomalies.filter(a => a.domain === 'shipping');
      this.renderer.renderAnomalies(shippingAnomalies, true);
    } else if (activeLens === 'agriculture') {
      const agricultureAnomalies = this.anomalies.filter(a => a.domain === 'agriculture');
      this.renderer.renderAnomalies(agricultureAnomalies, true);
    }
  }

  private setupInteractions(): void {
    if (!this.viewer) return;

    this.handler = new Cesium.ScreenSpaceEventHandler(this.viewer.scene.canvas);

    // Hover interaction
    this.handler.setInputAction((movement: Cesium.ScreenSpaceEventHandler.MotionEvent) => {
      const selectedId = this.stateService.selectedAnomaly()?.id ?? null;
      const pickedObject = this.viewer!.scene.pick(movement.endPosition);
      
      if (Cesium.defined(pickedObject) && pickedObject.id instanceof Cesium.Entity) {
        const anomaly = this.renderer.getAnomalyFromEntity(pickedObject.id);
        if (anomaly) {
          this.stateService.hoverAnomaly(anomaly);
          this.renderer.highlightAnomaly(anomaly.id, selectedId);
          this.viewer!.canvas.style.cursor = 'pointer';
          return;
        }
      }
      
      this.stateService.hoverAnomaly(null);
      this.renderer.highlightAnomaly(null, selectedId);
      this.viewer!.canvas.style.cursor = 'default';
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    // Click interaction
    this.handler.setInputAction((click: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      const pickedObject = this.viewer!.scene.pick(click.position);
      
      if (Cesium.defined(pickedObject) && pickedObject.id instanceof Cesium.Entity) {
        const anomaly = this.renderer.getAnomalyFromEntity(pickedObject.id);
        if (anomaly) {
          this.stateService.selectAnomaly(anomaly);
          return;
        }
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  }

  ngOnDestroy(): void {
    if (this.handler) {
      this.handler.destroy();
    }
    this.globeService.destroy();
  }
}

