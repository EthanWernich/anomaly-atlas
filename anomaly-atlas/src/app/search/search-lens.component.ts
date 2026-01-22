import { Component, inject, signal, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StateService, LensType } from '../core/state.service';

@Component({
  selector: 'app-search-lens',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="search-container" [class.active]="isActive()">
      <div class="search-input-wrapper">
        <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="11" cy="11" r="8"/>
          <path d="M21 21l-4.35-4.35"/>
        </svg>
        <input
          #searchInput
          type="text"
          class="search-input"
          placeholder="View the world through a lens…"
          [value]="searchValue()"
          (input)="onInput($event)"
          (keydown.enter)="onEnter()"
          (keydown.escape)="onEscape()"
          (focus)="onFocus()"
        />
        @if (isActive()) {
          <button class="clear-btn" (click)="clearLens()" aria-label="Clear lens">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        }
      </div>
      @if (showSuggestions()) {
        <div class="suggestions">
          @for (suggestion of filteredSuggestions(); track suggestion.lens; let i = $index) {
            <button 
              class="suggestion-item" 
              (click)="selectLens(suggestion.lens)"
              [class.highlighted]="highlightedIndex() === i"
            >
              <span class="suggestion-label">{{ suggestion.lens }}</span>
              <span class="suggestion-hint">{{ suggestion.hint }}</span>
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .search-container {
      position: relative;
      width: 320px;
    }

    .search-input-wrapper {
      display: flex;
      align-items: center;
      background: rgba(10, 10, 15, 0.85);
      border: 1px solid rgba(74, 85, 104, 0.3);
      border-radius: 8px;
      padding: 0 16px;
      height: 48px;
      backdrop-filter: blur(12px);
      transition: all 0.2s ease;
    }

    .search-container.active .search-input-wrapper {
      border-color: rgba(124, 152, 133, 0.5);
      background: rgba(10, 10, 15, 0.92);
    }

    .search-input-wrapper:focus-within {
      border-color: rgba(124, 152, 133, 0.4);
      box-shadow: 0 0 0 3px rgba(124, 152, 133, 0.08);
    }

    .search-icon {
      width: 18px;
      height: 18px;
      color: rgba(160, 174, 192, 0.6);
      flex-shrink: 0;
    }

    .search-input {
      flex: 1;
      background: transparent;
      border: none;
      outline: none;
      color: rgba(226, 232, 240, 0.9);
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 14px;
      letter-spacing: 0.01em;
      padding: 0 12px;
    }

    .search-input::placeholder {
      color: rgba(160, 174, 192, 0.5);
      font-style: italic;
    }

    .clear-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      background: rgba(74, 85, 104, 0.3);
      border: none;
      border-radius: 4px;
      cursor: pointer;
      color: rgba(160, 174, 192, 0.7);
      transition: all 0.15s ease;
    }

    .clear-btn:hover {
      background: rgba(74, 85, 104, 0.5);
      color: rgba(226, 232, 240, 0.9);
    }

    .clear-btn svg {
      width: 14px;
      height: 14px;
    }

    .suggestions {
      position: absolute;
      top: calc(100% + 8px);
      left: 0;
      right: 0;
      background: rgba(10, 10, 15, 0.95);
      border: 1px solid rgba(74, 85, 104, 0.3);
      border-radius: 8px;
      overflow: hidden;
      backdrop-filter: blur(12px);
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
    }

    .suggestion-item {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      width: 100%;
      padding: 14px 16px;
      background: transparent;
      border: none;
      cursor: pointer;
      text-align: left;
      transition: background 0.15s ease;
    }

    .suggestion-item:hover,
    .suggestion-item.highlighted {
      background: rgba(124, 152, 133, 0.1);
    }

    .suggestion-label {
      font-family: 'JetBrains Mono', monospace;
      font-size: 13px;
      color: rgba(124, 152, 133, 0.9);
      letter-spacing: 0.02em;
    }

    .suggestion-hint {
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 12px;
      color: rgba(160, 174, 192, 0.5);
      margin-top: 4px;
    }
  `],
})
export class SearchLensComponent {
  @ViewChild('searchInput') inputRef!: ElementRef<HTMLInputElement>;

  private stateService = inject(StateService);

  private readonly allSuggestions: { lens: LensType; hint: string }[] = [
    { lens: 'shipping', hint: 'View global shipping routes and anomalies' },
    { lens: 'agriculture', hint: 'View crop stress patterns and vegetation anomalies' },
  ];

  searchValue = signal('');
  showSuggestions = signal(false);
  highlightedIndex = signal(-1);
  filteredSuggestions = signal<{ lens: LensType; hint: string }[]>([]);
  isActive = this.stateService.isAnyLensActive;

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value.toLowerCase();
    this.searchValue.set(value);
    
    // Filter suggestions based on input
    const filtered = this.allSuggestions.filter(s => 
      s.lens.startsWith(value) && value.length > 0
    );
    
    this.filteredSuggestions.set(filtered);
    
    if (filtered.length > 0) {
      this.showSuggestions.set(true);
      this.highlightedIndex.set(0);
    } else {
      this.showSuggestions.set(false);
      this.highlightedIndex.set(-1);
    }
  }

  onFocus(): void {
    const value = this.searchValue().toLowerCase();
    const filtered = this.allSuggestions.filter(s => 
      s.lens.startsWith(value) && value.length > 0
    );
    
    this.filteredSuggestions.set(filtered);
    
    if (filtered.length > 0) {
      this.showSuggestions.set(true);
    }
  }

  onEnter(): void {
    const filtered = this.filteredSuggestions();
    const index = this.highlightedIndex();
    
    if (index >= 0 && index < filtered.length) {
      this.selectLens(filtered[index].lens);
    }
  }

  onEscape(): void {
    this.showSuggestions.set(false);
    this.inputRef.nativeElement.blur();
  }

  selectLens(lens: LensType): void {
    this.stateService.setLens(lens);
    this.searchValue.set(lens);
    this.showSuggestions.set(false);
  }

  clearLens(): void {
    this.stateService.setLens('none');
    this.searchValue.set('');
    this.showSuggestions.set(false);
  }
}

