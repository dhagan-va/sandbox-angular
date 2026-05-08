import { Component, OnInit, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';

export interface Branch {
  name: string;
  upstream: string | null;
  hash: string | null;
  message: string;
  type: 'local' | 'remote';
  isCurrent: boolean;
}

export interface BranchData {
  currentBranch: string;
  branches: Branch[];
}

@Component({
  selector: 'app-root',
  imports: [CommonModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  branches = signal<Branch[]>([]);
  currentBranch = signal('');
  loading = signal(true);
  error = signal('');

  // SVG layout constants
  readonly nodeW = 200;
  readonly nodeH = 44;
  readonly gapX = 260;
  readonly gapY = 70;
  readonly padX = 40;
  readonly padY = 40;

  constructor(private http: HttpClient) {}

  ngOnInit() {
    this.http.get<BranchData>('/api/branches').subscribe({
      next: data => {
        this.branches.set(data.branches);
        this.currentBranch.set(data.currentBranch);
        this.loading.set(false);
      },
      error: err => {
        this.error.set('Could not connect to the git API server. Is server/index.js running on port 3000?');
        this.loading.set(false);
      }
    });
  }

  /** Split branches into columns: main/master first, then local, then remote */
  get columns(): Branch[][] {
    const all = this.branches();
    const roots = all.filter(b => b.name === 'main' || b.name === 'master');
    const local = all.filter(b => b.type === 'local' && b.name !== 'main' && b.name !== 'master');
    const remote = all.filter(b => b.type === 'remote');
    const cols: Branch[][] = [];
    if (roots.length) cols.push(roots);
    if (local.length) cols.push(local);
    if (remote.length) cols.push(remote);
    return cols;
  }

  /** Flat list with (col, row) position for each branch */
  get nodes(): Array<Branch & { col: number; row: number; cx: number; cy: number }> {
    return this.columns.flatMap((col: Branch[], ci: number) =>
      col.map((b: Branch, ri: number) => ({
        ...b,
        col: ci,
        row: ri,
        cx: this.padX + ci * this.gapX + this.nodeW / 2,
        cy: this.padY + ri * this.gapY + this.nodeH / 2
      }))
    );
  }

  get svgWidth(): number {
    const cols = this.columns;
    return this.padX * 2 + cols.length * this.gapX;
  }

  get svgHeight(): number {
    const cols = this.columns;
    const maxRows = Math.max(1, ...cols.map((c: Branch[]) => c.length));
    return this.padY * 2 + maxRows * this.gapY;
  }

  /** Lines from root node (col 0) to each non-root node */
  get edges(): Array<{ x1: number; y1: number; x2: number; y2: number }> {
    const nodes = this.nodes;
    const root = nodes.find(n => n.col === 0);
    if (!root) return [];
    return nodes
      .filter(n => n.col > 0)
      .map(n => ({ x1: root.cx + this.nodeW / 2, y1: root.cy, x2: n.cx - this.nodeW / 2, y2: n.cy }));
  }

  trackByName(_: number, b: Branch) { return b.name; }
}
