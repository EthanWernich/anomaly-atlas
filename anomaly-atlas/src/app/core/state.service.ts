import { Injectable, signal, computed } from '@angular/core';
import { Anomaly } from '../anomalies/anomaly.model';

export type LensType = 'none' | 'shipping' | 'agriculture';

@Injectable({
  providedIn: 'root'
})
export class StateService {
  private readonly _activeLens = signal<LensType>('none');
  private readonly _selectedAnomaly = signal<Anomaly | null>(null);
  private readonly _hoveredAnomaly = signal<Anomaly | null>(null);

  readonly activeLens = this._activeLens.asReadonly();
  readonly selectedAnomaly = this._selectedAnomaly.asReadonly();
  readonly hoveredAnomaly = this._hoveredAnomaly.asReadonly();

  readonly isShippingLensActive = computed(() => this._activeLens() === 'shipping');
  readonly isAgricultureLensActive = computed(() => this._activeLens() === 'agriculture');
  readonly isAnyLensActive = computed(() => this._activeLens() !== 'none');
  readonly isPanelOpen = computed(() => this._selectedAnomaly() !== null);

  setLens(lens: LensType): void {
    this._activeLens.set(lens);
    if (lens === 'none') {
      this._selectedAnomaly.set(null);
    }
  }

  selectAnomaly(anomaly: Anomaly | null): void {
    this._selectedAnomaly.set(anomaly);
  }

  hoverAnomaly(anomaly: Anomaly | null): void {
    this._hoveredAnomaly.set(anomaly);
  }

  closePanel(): void {
    this._selectedAnomaly.set(null);
  }
}

