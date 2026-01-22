import { Injectable, NgZone } from '@angular/core';
import * as Cesium from 'cesium';
import { Anomaly, ShippingRoute } from './anomaly.model';

@Injectable({
  providedIn: 'root'
})
export class AnomalyRendererService {
  private routeEntities: Cesium.Entity[] = [];
  private anomalyEntities: Map<string, Cesium.Entity> = new Map();
  private viewer: Cesium.Viewer | null = null;

  constructor(private ngZone: NgZone) {}

  setViewer(viewer: Cesium.Viewer): void {
    this.viewer = viewer;
  }

  renderRoutes(routes: ShippingRoute[], visible: boolean): void {
    if (!this.viewer) return;

    this.ngZone.runOutsideAngular(() => {
      // Clear existing routes
      this.routeEntities.forEach(entity => {
        this.viewer!.entities.remove(entity);
      });
      this.routeEntities = [];

      if (!visible) return;

      routes.forEach(route => {
        const positions = route.path.flatMap(point => [point.lon, point.lat]);
        
        const entity = this.viewer!.entities.add({
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(positions),
            width: 3,
            material: new Cesium.PolylineGlowMaterialProperty({
              glowPower: 0.25,
              color: Cesium.Color.fromCssColorString('#6b7a8f').withAlpha(0.8),
            }),
            clampToGround: false,
          },
        });

        this.routeEntities.push(entity);
      });
    });
  }

  renderAnomalies(anomalies: Anomaly[], visible: boolean): void {
    if (!this.viewer) return;

    this.ngZone.runOutsideAngular(() => {
      // Clear existing anomaly markers
      this.anomalyEntities.forEach(entity => {
        this.viewer!.entities.remove(entity);
      });
      this.anomalyEntities.clear();

      if (!visible) return;

      anomalies.forEach(anomaly => {
        const color = this.getAnomalyColor(anomaly.severity);
        
        const entity = this.viewer!.entities.add({
          id: anomaly.id,
          position: Cesium.Cartesian3.fromDegrees(anomaly.lon, anomaly.lat, 100000),
          point: {
            pixelSize: 14,
            color: color.withAlpha(0.9),
            outlineColor: color.withAlpha(0.5),
            outlineWidth: 6,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          properties: {
            anomaly: anomaly,
          },
        });

        this.anomalyEntities.set(anomaly.id, entity);
      });
    });
  }

  private getAnomalyColor(severity: 'quiet' | 'elevated'): Cesium.Color {
    // Muted color palette - no red
    if (severity === 'elevated') {
      return Cesium.Color.fromCssColorString('#d4a574'); // Muted amber/gold
    }
    return Cesium.Color.fromCssColorString('#7c9885'); // Muted sage green
  }

  getAnomalyFromEntity(entity: Cesium.Entity): Anomaly | null {
    if (!entity.properties) return null;
    const anomalyProp = entity.properties['anomaly'];
    if (anomalyProp) {
      return anomalyProp.getValue(Cesium.JulianDate.now());
    }
    return null;
  }

  highlightAnomaly(anomalyId: string | null, selectedId: string | null = null): void {
    if (!this.viewer) return;

    this.ngZone.runOutsideAngular(() => {
      this.anomalyEntities.forEach((entity, id) => {
        const point = entity.point;
        if (!point) return;

        const anomaly = this.getAnomalyFromEntity(entity);
        if (!anomaly) return;

        const baseColor = this.getAnomalyColor(anomaly.severity);
        const isSelected = id === selectedId;
        const isHovered = id === anomalyId;
        const hasSelection = selectedId !== null;

        if (isSelected) {
          // Selected anomaly: high contrast
          point.pixelSize = new Cesium.ConstantProperty(16);
          point.color = new Cesium.ConstantProperty(baseColor.withAlpha(1.0));
          point.outlineColor = new Cesium.ConstantProperty(baseColor.withAlpha(0.6));
          point.outlineWidth = new Cesium.ConstantProperty(10);
        } else if (isHovered && !hasSelection) {
          // Hovered (no selection): slight emphasis
          point.pixelSize = new Cesium.ConstantProperty(16);
          point.color = new Cesium.ConstantProperty(baseColor.withAlpha(0.9));
          point.outlineWidth = new Cesium.ConstantProperty(10);
        } else if (hasSelection) {
          // Not selected but something else is: dimmed
          point.pixelSize = new Cesium.ConstantProperty(10);
          point.color = new Cesium.ConstantProperty(baseColor.withAlpha(0.35));
          point.outlineColor = new Cesium.ConstantProperty(baseColor.withAlpha(0.15));
          point.outlineWidth = new Cesium.ConstantProperty(4);
        } else {
          // Normal state
          point.pixelSize = new Cesium.ConstantProperty(14);
          point.color = new Cesium.ConstantProperty(baseColor.withAlpha(0.9));
          point.outlineColor = new Cesium.ConstantProperty(baseColor.withAlpha(0.5));
          point.outlineWidth = new Cesium.ConstantProperty(6);
        }
      });
    });
  }

  selectAnomaly(anomalyId: string | null): void {
    this.highlightAnomaly(null, anomalyId);
  }

  clearAll(): void {
    this.renderRoutes([], false);
    this.renderAnomalies([], false);
  }
}

