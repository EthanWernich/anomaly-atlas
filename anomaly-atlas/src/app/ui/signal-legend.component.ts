import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-signal-legend',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="legend">
      <h4 class="legend-title">Signal Strength</h4>
      <div class="legend-items">
        <div class="legend-item">
          <span class="legend-indicator quiet"></span>
          <div class="legend-text">
            <span class="legend-label">Quiet</span>
            <span class="legend-desc">Early deviation, low confidence</span>
          </div>
        </div>
        <div class="legend-item">
          <span class="legend-indicator elevated"></span>
          <div class="legend-text">
            <span class="legend-label">Elevated</span>
            <span class="legend-desc">Persistent deviation across observations</span>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .legend {
      position: fixed;
      bottom: 24px;
      left: 32px;
      background: rgba(10, 10, 15, 0.8);
      border: 1px solid rgba(74, 85, 104, 0.2);
      border-radius: 8px;
      padding: 14px 18px;
      backdrop-filter: blur(12px);
      pointer-events: auto;
    }

    .legend-title {
      font-family: 'JetBrains Mono', monospace;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: rgba(160, 174, 192, 0.5);
      margin: 0 0 12px 0;
      font-weight: 400;
    }

    .legend-items {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .legend-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }

    .legend-indicator {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      margin-top: 3px;
      flex-shrink: 0;
    }

    .legend-indicator.quiet {
      background: rgba(124, 152, 133, 0.8);
    }

    .legend-indicator.elevated {
      background: rgba(212, 165, 116, 0.8);
    }

    .legend-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .legend-label {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 12px;
      color: rgba(200, 210, 220, 0.8);
    }

    .legend-desc {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 11px;
      color: rgba(160, 174, 192, 0.5);
      max-width: 180px;
    }
  `],
})
export class SignalLegendComponent {}

