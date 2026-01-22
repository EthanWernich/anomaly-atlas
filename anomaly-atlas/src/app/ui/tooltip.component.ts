import { Component, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { StateService } from '../core/state.service';

@Component({
  selector: 'app-tooltip',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (anomaly(); as a) {
      <div class="tooltip">
        <div class="tooltip-type">{{ a.type }}</div>
        <div class="tooltip-region">{{ a.region }}</div>
        <div class="tooltip-date">First observed: {{ formatDate(a.firstObserved) }}</div>
      </div>
    }
  `,
  styles: [`
    .tooltip {
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(10, 10, 15, 0.92);
      border: 1px solid rgba(74, 85, 104, 0.3);
      border-radius: 8px;
      padding: 14px 20px;
      backdrop-filter: blur(12px);
      pointer-events: none;
      z-index: 100;
      min-width: 200px;
      text-align: center;
      animation: tooltipFadeIn 0.2s ease-out;
    }

    @keyframes tooltipFadeIn {
      from {
        opacity: 0;
        transform: translateX(-50%) translateY(8px);
      }
      to {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }
    }

    .tooltip-type {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: rgba(124, 152, 133, 0.8);
      margin-bottom: 6px;
    }

    .tooltip-region {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 15px;
      color: rgba(226, 232, 240, 0.9);
      font-weight: 500;
      margin-bottom: 8px;
    }

    .tooltip-date {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 12px;
      color: rgba(160, 174, 192, 0.6);
    }
  `],
})
export class TooltipComponent {
  private stateService = inject(StateService);
  
  anomaly = computed(() => {
    // Only show tooltip if there's a hovered anomaly but no selected anomaly
    const selected = this.stateService.selectedAnomaly();
    const hovered = this.stateService.hoveredAnomaly();
    return selected ? null : hovered;
  });

  formatDate(dateStr: string): string {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric' 
    });
  }
}

