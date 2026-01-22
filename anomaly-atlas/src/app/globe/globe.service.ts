import { Injectable, NgZone } from '@angular/core';
import * as Cesium from 'cesium';

@Injectable({
  providedIn: 'root'
})
export class GlobeService {
  private viewer: Cesium.Viewer | null = null;

  constructor(private ngZone: NgZone) {}

  initialize(container: HTMLElement): Cesium.Viewer {
    // Set Cesium base URL
    (window as any).CESIUM_BASE_URL = '/assets/cesium/';

    this.ngZone.runOutsideAngular(() => {
      this.viewer = new Cesium.Viewer(container, {
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        infoBox: false,
        navigationHelpButton: false,
        sceneModePicker: false,
        selectionIndicator: false,
        timeline: false,
        animation: false,
        fullscreenButton: false,
        vrButton: false,
        creditContainer: document.createElement('div'),
        terrain: undefined,
        baseLayer: Cesium.ImageryLayer.fromProviderAsync(
          Cesium.TileMapServiceImageryProvider.fromUrl(
            Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII')
          )
        ),
        skyBox: false,
        skyAtmosphere: new Cesium.SkyAtmosphere(),
        contextOptions: {
          webgl: {
            alpha: true,
          },
        },
      });

      // High DPI / Retina support
      this.viewer.resolutionScale = window.devicePixelRatio || 1;
      
      // Dark theme configuration
      this.configureGlobeAppearance();
      
      // Set initial camera position
      this.setCameraPosition();
      
      // Add subtle ambient rotation
      this.addAmbientMotion();
    });

    return this.viewer!;
  }

  private configureGlobeAppearance(): void {
    if (!this.viewer) return;

    const scene = this.viewer.scene;
    const globe = scene.globe;

    // Dark atmosphere
    scene.backgroundColor = Cesium.Color.fromCssColorString('#0a0a0f');
    
    // Globe appearance
    globe.baseColor = Cesium.Color.fromCssColorString('#0d1117');
    globe.enableLighting = false;
    globe.showGroundAtmosphere = true;
    
    // Atmosphere settings for dark theme
    if (scene.skyAtmosphere) {
      scene.skyAtmosphere.hueShift = -0.05;
      scene.skyAtmosphere.saturationShift = -0.3;
      scene.skyAtmosphere.brightnessShift = -0.5;
    }

    // Fog for depth
    scene.fog.enabled = true;
    scene.fog.density = 0.0002;
    scene.fog.screenSpaceErrorFactor = 4;
  }

  private setCameraPosition(): void {
    if (!this.viewer) return;

    this.viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(60, 20, 25000000),
      orientation: {
        heading: Cesium.Math.toRadians(0),
        pitch: Cesium.Math.toRadians(-90),
        roll: 0,
      },
    });
  }

  private addAmbientMotion(): void {
    if (!this.viewer) return;

    const scene = this.viewer.scene;
    let lastTime = Date.now();

    scene.postRender.addEventListener(() => {
      const currentTime = Date.now();
      const delta = (currentTime - lastTime) / 1000;
      lastTime = currentTime;

      // Very subtle rotation - completes one rotation in about 10 minutes
      const rotationRate = Cesium.Math.toRadians(0.006) * delta;
      this.viewer!.camera.rotate(Cesium.Cartesian3.UNIT_Z, rotationRate);
    });
  }

  getViewer(): Cesium.Viewer | null {
    return this.viewer;
  }

  destroy(): void {
    if (this.viewer) {
      this.viewer.destroy();
      this.viewer = null;
    }
  }
}

