import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { StateService } from '../core/state.service';

@Component({
  selector: 'app-side-panel',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="panel-overlay" [class.open]="isOpen()" (click)="close()"></div>
    <aside class="panel" [class.open]="isOpen()">
      @if (anomaly(); as a) {
        <header class="panel-header">
          <div class="panel-type">
            <span class="type-indicator" [class.elevated]="a.severity === 'elevated'"></span>
            {{ a.type }}
          </div>
          <button class="close-btn" (click)="close()" aria-label="Close panel">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </header>

        <div class="panel-content">
          @if (a.type === 'Port Dwell Drift' && a.portName) {
            <section class="panel-section">
              <h3 class="section-label">Port</h3>
              <p class="section-value port-name">{{ a.portName }}</p>
            </section>
          }

          @if (a.type === 'Crop Stress Drift' && a.regionName) {
            <section class="panel-section">
              <h3 class="section-label">Monitoring Region</h3>
              <p class="section-value region-name">{{ a.regionName }}</p>
            </section>
          }

          <section class="panel-section">
            <h3 class="section-label">{{ a.domain === 'agriculture' ? 'Area' : 'Region' }}</h3>
            <p class="section-value region">{{ a.region }}</p>
          </section>

          <section class="panel-section">
            <h3 class="section-label">Signal Strength</h3>
            <p class="section-value severity" [class.elevated]="a.severity === 'elevated'">
              {{ a.severity === 'elevated' ? 'Elevated' : 'Quiet' }}
            </p>
          </section>

          <section class="panel-section metadata-group">
            <div class="metadata-row">
              <div class="metadata-item">
                <span class="metadata-label">First Observed</span>
                <span class="metadata-value">{{ formatDate(a.firstObserved) }}</span>
              </div>
              <div class="metadata-item">
                <span class="metadata-label">Coordinates</span>
                <span class="metadata-value mono">{{ a.lat.toFixed(2) }}°, {{ a.lon.toFixed(2) }}°</span>
              </div>
            </div>
            <div class="metadata-row">
              <div class="metadata-item">
                <span class="metadata-label">Baseline</span>
                <span class="metadata-value">{{ a.baselineWindow }}</span>
              </div>
              <div class="metadata-item">
                <span class="metadata-label">Observation</span>
                <span class="metadata-value">{{ a.observationWindow }}</span>
              </div>
            </div>
          </section>

          <section class="panel-section narrative">
            <h3 class="section-label">Observation</h3>
            <div class="section-narrative">
              @for (line of getNarrativeLines(a.narrative); track line) {
                <p class="narrative-line">{{ line }}</p>
              }
            </div>
          </section>

          @if (a.previouslyNotes) {
            <section class="panel-section previously">
              <h3 class="section-label">Previously</h3>
              <p class="section-value muted">{{ a.previouslyNotes }}</p>
            </section>
          }

          @if (a.confidenceNotes) {
            <section class="panel-section confidence">
              <p class="confidence-note">{{ a.confidenceNotes }}</p>
            </section>
          }
        </div>
      }
    </aside>
  `,
  styles: [`
    .panel-overlay {
      position: fixed;
      inset: 0;
      background: transparent;
      pointer-events: none;
      z-index: 199;
    }

    .panel-overlay.open {
      pointer-events: auto;
    }

    .panel {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      width: 400px;
      background: rgba(10, 10, 15, 0.96);
      border-left: 1px solid rgba(74, 85, 104, 0.2);
      backdrop-filter: blur(20px);
      transform: translateX(100%);
      transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      z-index: 200;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .panel.open {
      transform: translateX(0);
    }

    .panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 24px;
      border-bottom: 1px solid rgba(74, 85, 104, 0.15);
    }

    .panel-type {
      display: flex;
      align-items: center;
      gap: 10px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: rgba(160, 174, 192, 0.7);
    }

    .type-indicator {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: rgba(124, 152, 133, 0.8);
    }

    .type-indicator.elevated {
      background: rgba(212, 165, 116, 0.8);
    }

    .close-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      background: transparent;
      border: 1px solid rgba(74, 85, 104, 0.2);
      border-radius: 6px;
      cursor: pointer;
      color: rgba(160, 174, 192, 0.6);
      transition: all 0.15s ease;
    }

    .close-btn:hover {
      background: rgba(74, 85, 104, 0.2);
      color: rgba(226, 232, 240, 0.9);
    }

    .close-btn svg {
      width: 16px;
      height: 16px;
    }

    .panel-content {
      flex: 1;
      overflow-y: auto;
      padding: 8px 0;
    }

    .panel-section {
      padding: 20px 24px;
      border-bottom: 1px solid rgba(74, 85, 104, 0.08);
    }

    .panel-section.narrative {
      border-bottom: 1px solid rgba(74, 85, 104, 0.08);
    }

    .panel-section.previously {
      border-bottom: 1px solid rgba(74, 85, 104, 0.08);
    }

    .panel-section.confidence {
      border-bottom: none;
      padding-top: 16px;
      padding-bottom: 24px;
    }

    .section-label {
      font-family: 'JetBrains Mono', monospace;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: rgba(160, 174, 192, 0.5);
      margin: 0 0 8px 0;
      font-weight: 400;
    }

    .section-value {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 15px;
      color: rgba(226, 232, 240, 0.85);
      margin: 0;
      line-height: 1.4;
    }

    .section-value.region {
      font-size: 18px;
      font-weight: 500;
      color: rgba(226, 232, 240, 0.95);
    }

    .section-value.port-name {
      font-size: 17px;
      font-weight: 500;
      color: rgba(226, 232, 240, 0.9);
    }

    .section-value.region-name {
      font-size: 17px;
      font-weight: 500;
      color: rgba(226, 232, 240, 0.9);
    }

    .section-value.mono {
      font-family: 'JetBrains Mono', monospace;
      font-size: 13px;
      letter-spacing: 0.02em;
    }

    .section-value.muted {
      font-size: 13px;
      color: rgba(160, 174, 192, 0.65);
      font-style: italic;
    }

    .section-value.severity {
      color: rgba(124, 152, 133, 0.9);
    }

    .section-value.severity.elevated {
      color: rgba(212, 165, 116, 0.9);
    }

    /* Metadata group */
    .metadata-group {
      padding: 16px 24px;
    }

    .metadata-row {
      display: flex;
      gap: 24px;
      margin-bottom: 12px;
    }

    .metadata-row:last-child {
      margin-bottom: 0;
    }

    .metadata-item {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .metadata-label {
      font-family: 'JetBrains Mono', monospace;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: rgba(160, 174, 192, 0.4);
    }

    .metadata-value {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 13px;
      color: rgba(200, 210, 220, 0.7);
    }

    .metadata-value.mono {
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px;
    }

    /* Narrative */
    .section-narrative {
      margin: 0;
    }

    .narrative-line {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 14px;
      line-height: 1.65;
      color: rgba(200, 210, 220, 0.75);
      margin: 0 0 12px 0;
    }

    .narrative-line:last-child {
      margin-bottom: 0;
    }

    /* Confidence note */
    .confidence-note {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 12px;
      line-height: 1.5;
      color: rgba(160, 174, 192, 0.45);
      margin: 0;
      font-style: italic;
    }

    /* Scrollbar styling */
    .panel-content::-webkit-scrollbar {
      width: 6px;
    }

    .panel-content::-webkit-scrollbar-track {
      background: transparent;
    }

    .panel-content::-webkit-scrollbar-thumb {
      background: rgba(74, 85, 104, 0.3);
      border-radius: 3px;
    }

    .panel-content::-webkit-scrollbar-thumb:hover {
      background: rgba(74, 85, 104, 0.5);
    }
  `],
})
export class SidePanelComponent {
  private stateService = inject(StateService);
  
  isOpen = this.stateService.isPanelOpen;
  anomaly = this.stateService.selectedAnomaly;

  close(): void {
    this.stateService.closePanel();
  }

  formatDate(dateStr: string): string {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric' 
    });
  }

  getNarrativeLines(narrative: string): string[] {
    return narrative.split('\n').filter(line => line.trim().length > 0);
  }
}
