import { Component, inject } from '@angular/core';
import { GlobeComponent } from './globe/globe.component';
import { SearchLensComponent } from './search/search-lens.component';
import { SidePanelComponent } from './ui/side-panel.component';
import { TooltipComponent } from './ui/tooltip.component';
import { SignalLegendComponent } from './ui/signal-legend.component';
import { StateService } from './core/state.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    GlobeComponent,
    SearchLensComponent,
    SidePanelComponent,
    TooltipComponent,
    SignalLegendComponent,
  ],
  template: `
    <main class="atlas-container">
      <app-globe />
      
      <div class="vignette"></div>
      
      <div class="ui-layer">
        <header class="header">
          <div class="brand">
            <span class="brand-name">Anomaly Atlas</span>
            <span class="brand-tagline">Global Shipping Awareness</span>
          </div>
          <app-search-lens />
        </header>

        @if (isShippingActive()) {
          <app-signal-legend />
        }
      </div>

      <app-tooltip />
      <app-side-panel />
    </main>
  `,
  styles: [`
    :host {
      display: block;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
    }

    .atlas-container {
      position: relative;
      width: 100%;
      height: 100%;
      background: #0a0a0f;
    }

    .vignette {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 5;
      background: radial-gradient(
        ellipse at center,
        transparent 40%,
        rgba(10, 10, 15, 0.4) 80%,
        rgba(10, 10, 15, 0.7) 100%
      );
    }

    .ui-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 10;
    }

    .header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      padding: 24px 32px;
      pointer-events: auto;
    }

    .brand {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .brand-name {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 18px;
      font-weight: 500;
      letter-spacing: 0.02em;
      color: rgba(226, 232, 240, 0.9);
    }

    .brand-tagline {
      font-family: 'JetBrains Mono', monospace;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.15em;
      color: rgba(160, 174, 192, 0.5);
    }
  `],
})
export class AppComponent {
  private stateService = inject(StateService);
  isShippingActive = this.stateService.isShippingLensActive;
}
