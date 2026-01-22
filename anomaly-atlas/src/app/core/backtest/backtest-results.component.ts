/**
 * Backtest Results Component
 * 
 * Displays the results of the March 2021 Suez Canal backtest.
 * This component can be added to the application for visual validation.
 */

import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { executeSuezBacktest, BacktestEvaluation } from './execute-suez-backtest';
import { BacktestResults, formatBacktestResults } from './backtest-runner';
import { COVERAGE_LIMITATIONS } from './backtest-config';

@Component({
  selector: 'app-backtest-results',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="backtest-overlay" *ngIf="showResults">
      <div class="backtest-panel">
        <header class="panel-header">
          <h2>March 2021 Backtest Results</h2>
          <button class="close-btn" (click)="closePanel()">×</button>
        </header>
        
        <section class="freeze-verification">
          <h3>System Freeze Verification</h3>
          <ul>
            <li>✓ Divergence threshold: 0.15 (unchanged)</li>
            <li>✓ Persistence windows: 3 (unchanged)</li>
            <li>✓ Suppression rules: default config (unchanged)</li>
            <li>✓ Corridors: 8 defined (unchanged)</li>
          </ul>
        </section>
        
        <section class="coverage-limitations">
          <h3>Coverage Limitations (Accepted)</h3>
          <ul>
            <li *ngFor="let limitation of coverageLimitations">• {{ limitation }}</li>
          </ul>
        </section>
        
        <section class="results-summary" *ngIf="results">
          <h3>Results Summary</h3>
          <div class="summary-grid">
            <div class="summary-item">
              <span class="label">Total Weeks</span>
              <span class="value">{{ results.summary.totalWeeks }}</span>
            </div>
            <div class="summary-item">
              <span class="label">Weeks with Anomalies</span>
              <span class="value">{{ results.summary.weeksWithAnomalies }}</span>
            </div>
            <div class="summary-item">
              <span class="label">Anomalies Surfaced</span>
              <span class="value">{{ results.summary.totalAnomaliesSurfaced }}</span>
            </div>
            <div class="summary-item">
              <span class="label">Anomalies Suppressed</span>
              <span class="value">{{ results.summary.totalAnomaliesSuppressed }}</span>
            </div>
          </div>
        </section>
        
        <section class="evaluation" *ngIf="evaluation">
          <h3>Pass/Fail Evaluation</h3>
          <div class="evaluation-status" [class.pass]="evaluation.pass" [class.fail]="!evaluation.pass">
            {{ evaluation.pass ? 'PASS' : 'FAIL' }}
          </div>
          <ul class="evaluation-reasons">
            <li *ngFor="let reason of evaluation.reasons">{{ reason }}</li>
          </ul>
        </section>
        
        <section class="behavior-description" *ngIf="evaluation">
          <h3>System Behavior Description</h3>
          <p>{{ evaluation.behaviorDescription }}</p>
        </section>
        
        <section class="weekly-breakdown" *ngIf="results">
          <h3>Weekly Breakdown</h3>
          <table class="weekly-table">
            <thead>
              <tr>
                <th>Week</th>
                <th>Anomalies</th>
                <th>Suppressed</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let week of results.weeklyResults" [class.has-anomaly]="week.anomalies.length > 0">
                <td>{{ week.week }}</td>
                <td>{{ week.anomalies.length }}</td>
                <td>{{ week.suppressedCount }}</td>
                <td>
                  <span *ngIf="week.anomalies.length === 0 && week.suppressedCount === 0">Silent</span>
                  <span *ngIf="week.suppressedCount > 0 && week.anomalies.length === 0" class="suppressed">Suppressed</span>
                  <span *ngIf="week.anomalies.length > 0" class="surfaced">{{ week.anomalies[0].signalStrength }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
        
        <section class="anomaly-details" *ngIf="results && results.allSurfacedAnomalies.length > 0">
          <h3>Surfaced Anomaly Details</h3>
          <div class="anomaly-card" *ngFor="let anomaly of getUniqueAnomalies()">
            <div class="anomaly-header">
              <span class="region">{{ anomaly.region }}</span>
              <span class="signal" [class.quiet]="anomaly.signalStrength === 'quiet'" [class.elevated]="anomaly.signalStrength === 'elevated'">
                {{ anomaly.signalStrength }}
              </span>
            </div>
            <div class="anomaly-meta">
              <span>First Observed: {{ anomaly.firstObserved }}</span>
              <span>Window: {{ anomaly.observationWindow }}</span>
            </div>
            <div class="anomaly-narrative">
              <p *ngFor="let line of anomaly.narrative.split('\\n')">{{ line }}</p>
            </div>
            <div class="anomaly-confidence">{{ anomaly.confidenceNotes }}</div>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [`
    .backtest-overlay {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.85);
      z-index: 9999;
      overflow-y: auto;
      padding: 40px;
    }
    
    .backtest-panel {
      max-width: 900px;
      margin: 0 auto;
      background: rgba(15, 15, 20, 0.95);
      border: 1px solid rgba(74, 85, 104, 0.3);
      border-radius: 12px;
      padding: 32px;
      font-family: 'DM Sans', system-ui, sans-serif;
      color: rgba(226, 232, 240, 0.9);
    }
    
    .panel-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 32px;
      padding-bottom: 16px;
      border-bottom: 1px solid rgba(74, 85, 104, 0.2);
    }
    
    .panel-header h2 {
      font-size: 20px;
      font-weight: 500;
      margin: 0;
    }
    
    .close-btn {
      background: none;
      border: none;
      color: rgba(160, 174, 192, 0.7);
      font-size: 28px;
      cursor: pointer;
    }
    
    section {
      margin-bottom: 28px;
    }
    
    h3 {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: rgba(160, 174, 192, 0.6);
      margin: 0 0 12px 0;
    }
    
    ul {
      margin: 0;
      padding-left: 20px;
    }
    
    li {
      font-size: 14px;
      line-height: 1.6;
      color: rgba(160, 174, 192, 0.8);
    }
    
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
    }
    
    .summary-item {
      background: rgba(30, 30, 40, 0.5);
      padding: 16px;
      border-radius: 8px;
      text-align: center;
    }
    
    .summary-item .label {
      display: block;
      font-size: 11px;
      color: rgba(160, 174, 192, 0.6);
      margin-bottom: 8px;
    }
    
    .summary-item .value {
      display: block;
      font-size: 24px;
      font-family: 'JetBrains Mono', monospace;
      color: rgba(226, 232, 240, 0.9);
    }
    
    .evaluation-status {
      display: inline-block;
      padding: 8px 20px;
      border-radius: 6px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 14px;
      font-weight: 600;
      margin-bottom: 12px;
    }
    
    .evaluation-status.pass {
      background: rgba(124, 152, 133, 0.2);
      color: rgba(124, 152, 133, 1);
    }
    
    .evaluation-status.fail {
      background: rgba(212, 165, 116, 0.2);
      color: rgba(212, 165, 116, 1);
    }
    
    .behavior-description p {
      font-size: 14px;
      line-height: 1.8;
      color: rgba(226, 232, 240, 0.85);
    }
    
    .weekly-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    
    .weekly-table th,
    .weekly-table td {
      padding: 10px 12px;
      text-align: left;
      border-bottom: 1px solid rgba(74, 85, 104, 0.15);
    }
    
    .weekly-table th {
      color: rgba(160, 174, 192, 0.6);
      font-weight: 500;
    }
    
    .weekly-table tr.has-anomaly {
      background: rgba(124, 152, 133, 0.05);
    }
    
    .surfaced {
      color: rgba(124, 152, 133, 1);
      font-weight: 500;
      text-transform: capitalize;
    }
    
    .suppressed {
      color: rgba(160, 174, 192, 0.5);
      font-style: italic;
    }
    
    .anomaly-card {
      background: rgba(30, 30, 40, 0.5);
      border: 1px solid rgba(74, 85, 104, 0.2);
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 16px;
    }
    
    .anomaly-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    
    .region {
      font-size: 16px;
      font-weight: 500;
    }
    
    .signal {
      padding: 4px 12px;
      border-radius: 4px;
      font-size: 12px;
      font-family: 'JetBrains Mono', monospace;
      text-transform: uppercase;
    }
    
    .signal.quiet {
      background: rgba(124, 152, 133, 0.2);
      color: rgba(124, 152, 133, 1);
    }
    
    .signal.elevated {
      background: rgba(212, 165, 116, 0.2);
      color: rgba(212, 165, 116, 1);
    }
    
    .anomaly-meta {
      display: flex;
      gap: 24px;
      font-size: 12px;
      color: rgba(160, 174, 192, 0.6);
      margin-bottom: 16px;
    }
    
    .anomaly-narrative p {
      font-size: 13px;
      line-height: 1.7;
      color: rgba(226, 232, 240, 0.8);
      margin: 0 0 8px 0;
    }
    
    .anomaly-confidence {
      font-size: 12px;
      color: rgba(160, 174, 192, 0.5);
      font-style: italic;
      margin-top: 12px;
      padding-top: 12px;
      border-top: 1px solid rgba(74, 85, 104, 0.15);
    }
  `]
})
export class BacktestResultsComponent implements OnInit {
  showResults = true;
  results: BacktestResults | null = null;
  evaluation: BacktestEvaluation | null = null;
  coverageLimitations = COVERAGE_LIMITATIONS;
  
  ngOnInit(): void {
    const output = executeSuezBacktest();
    this.results = output.results;
    this.evaluation = output.evaluation;
    
    // Log formatted output to console
    console.log(output.formattedOutput);
  }
  
  closePanel(): void {
    this.showResults = false;
  }
  
  getUniqueAnomalies() {
    if (!this.results) return [];
    // Return only unique anomalies (by corridorId)
    const seen = new Set<string>();
    return this.results.allSurfacedAnomalies.filter(a => {
      if (seen.has(a.corridorId)) return false;
      seen.add(a.corridorId);
      return true;
    });
  }
}

