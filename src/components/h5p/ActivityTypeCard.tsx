import '../../styles/components/ActivityTypeCard.css';

function ActivityPreview({ name }: { name: string }) {
  const rows = [0, 1, 2];
  const sketch = name.includes('Crossword')
    ? rows.map(row => [0, 1, 2, 3].map(col => <rect key={`${row}-${col}`} x={52 + col * 16} y={30 + row * 16} width="13" height="13" rx="1" fill={(row + col) % 3 ? 'var(--studio-surface, var(--color-background))' : 'var(--studio-ink, var(--color-foreground))'} stroke="var(--studio-muted, var(--color-muted-foreground))" />))
    : name.includes('Chart') ? <><path d="M28 75h113M28 75V31" fill="none" stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="2" /><rect x="43" y="51" width="17" height="24" rx="2" fill="var(--studio-line-strong, var(--color-border))" /><rect x="73" y="40" width="17" height="35" rx="2" fill="var(--studio-ink, var(--color-foreground))" /><rect x="103" y="29" width="17" height="46" rx="2" fill="var(--studio-line-strong, var(--color-border))" /></>
      : name.includes('Timeline') ? <><path d="M24 56h120" stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="3" />{[42, 82, 122].map((x, index) => <g key={x}><circle cx={x} cy="56" r="6" fill={index === 1 ? 'var(--studio-ink, var(--color-foreground))' : 'var(--studio-surface, var(--color-background))'} stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="2" /><path d={`M${x - 10} ${index === 1 ? 38 : 73}h20`} stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="3" strokeLinecap="round" /></g>)}</>
        : name.includes('Documentation') ? <><rect x="36" y="25" width="96" height="55" rx="3" fill="var(--studio-soft, var(--color-muted))" stroke="var(--studio-muted, var(--color-muted-foreground))" /><path d="M48 39h54M48 49h70M48 59h38" stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="3" strokeLinecap="round" /><rect x="48" y="68" width="70" height="6" rx="2" fill="var(--studio-line, var(--color-border))" /></>
          : name.includes('Branching') ? <><circle cx="48" cy="36" r="9" fill="var(--studio-ink, var(--color-foreground))" /><circle cx="105" cy="35" r="8" fill="var(--studio-surface, var(--color-background))" stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="2" /><circle cx="105" cy="71" r="8" fill="var(--studio-surface, var(--color-background))" stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="2" /><path d="M57 36h25l14 0M58 40l25 30h13" fill="none" stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="2" /></>
            : name.includes('Dialog') || name.includes('Flash') ? <><rect x="36" y="30" width="90" height="50" rx="5" fill="var(--studio-soft, var(--color-muted))" stroke="var(--studio-muted, var(--color-muted-foreground))" /><path d="M51 47h58M51 58h40" stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="3" strokeLinecap="round" /></>
              : name.includes('Blanks') || name.includes('DragText') || name.includes('MarkTheWords') ? <><path d="M20 37h124M20 56h44m50 0h30M20 75h80" stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="4" strokeLinecap="round" /><rect x="70" y="48" width="38" height="15" rx="4" fill="var(--studio-line, var(--color-border))" stroke="var(--studio-muted, var(--color-muted-foreground))" /></>
                : name.includes('TrueFalse') ? <><rect x="25" y="39" width="53" height="31" rx="5" fill="var(--studio-line, var(--color-border))" stroke="var(--studio-muted, var(--color-muted-foreground))" /><rect x="90" y="39" width="53" height="31" rx="5" fill="var(--studio-ink, var(--color-foreground))" /><path d="M41 55h20M107 55h20" stroke="var(--studio-surface, var(--color-background))" strokeWidth="3" strokeLinecap="round" /></>
                  : rows.map((row, index) => <g key={row}><circle cx="24" cy={37 + row * 19} r="5" fill={index === 1 ? 'var(--studio-ink, var(--color-foreground))' : 'var(--studio-surface, var(--color-background))'} stroke="var(--studio-muted, var(--color-muted-foreground))" /><path d={`M38 ${37 + row * 19}h${index === 2 ? 60 : 99}`} stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="4" strokeLinecap="round" /></g>);
  return <svg viewBox="0 0 168 96" className="studio-type-preview" aria-hidden="true" focusable="false">
    <rect x="1" y="1" width="166" height="94" rx="8" fill="var(--studio-surface, var(--color-background))" stroke="var(--studio-line, var(--color-border))" />
    <path d="M16 18h82" stroke="var(--studio-muted, var(--color-muted-foreground))" strokeWidth="4" strokeLinecap="round" />
    {sketch}
  </svg>;
}

export default function ActivityTypeCard({ illustration, title, description, selected, disabled, onSelect }: {
  illustration: string;
  title: string;
  description?: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button type="button" className="studio-type-card" aria-pressed={selected} disabled={disabled} onClick={onSelect}>
      <ActivityPreview name={illustration} />
      <strong>{title}</strong>
      {description && <small>{description}</small>}
    </button>
  );
}
