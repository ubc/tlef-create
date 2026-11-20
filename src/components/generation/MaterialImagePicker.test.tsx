import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MaterialImagePicker from './MaterialImagePicker';
import { materialsApi, quizApi, type MaterialImageInventory, type MaterialImageSelection } from '../../services/api';

vi.mock('../../services/api', () => ({
  quizApi: { getQuiz: vi.fn() },
  materialsApi: { listImages: vi.fn(), extractImages: vi.fn(), getImageUrl: (materialId: string, imageId: string) => `/api/create/materials/${materialId}/images/${imageId}` }
}));
const materialId = 'abcdef123456789012345678', otherId = 'bbbbbbbbbbbbbbbbbbbbbbbb', imageId = 'mi_' + '1'.repeat(32), sha256 = 'a'.repeat(64);
const selected: MaterialImageSelection = { materialId, imageId, sha256 };
const inventory = (changes = {}): MaterialImageInventory => ({ images: [{ ...selected, materialName: 'Synthetic diagram', sourceKind: 'pdf-page-render',
  pageNumber: 2, context: 'Two visible branches', caption: 'Branch comparison', mimeType: 'image/png', width: 600, height: 800, byteSize: 8000, sourceReference: { materialId, pageNumber: 2 } }],
  extraction: { version: 'uploaded-material-images-v1', status: 'ready', imageCount: 1, skippedCount: 0, warnings: [], processedAt: '2026-10-17T00:00:00Z' }, ...changes });
const quiz = (materials: unknown[] = [{ _id: materialId, name: 'Synthetic diagram', type: 'pdf' }]) => ({ quiz: { _id: 'quiz', materials } });
beforeEach(() => {
  vi.clearAllMocks(); vi.mocked(quizApi.getQuiz).mockResolvedValue(quiz() as never);
  vi.mocked(materialsApi.listImages).mockResolvedValue(inventory()); vi.mocked(materialsApi.extractImages).mockResolvedValue(inventory());
});

describe('MaterialImagePicker', () => {
  it('does not request materials, extract images or call a model before the option is enabled', () => {
    render(<MaterialImagePicker quizId="quiz" onChange={vi.fn()} />);
    expect(screen.getByRole('checkbox', { name: 'Use material image' })).not.toBeChecked();
    expect(quizApi.getQuiz).not.toHaveBeenCalled(); expect(materialsApi.listImages).not.toHaveBeenCalled(); expect(materialsApi.extractImages).not.toHaveBeenCalled();
  });
  it('lists only current quiz assignments and emits only the selected image identity and exact hash', async () => {
    const onChange = vi.fn(); render(<MaterialImagePicker quizId="quiz" materialIds={[materialId, otherId]} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Use material image' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Synthetic diagram: PDF page 2' }));
    expect(materialsApi.listImages).toHaveBeenCalledExactlyOnceWith(materialId);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(selected);
    expect(screen.getByRole('img')).toHaveAttribute('src', `/api/create/materials/${materialId}/images/${imageId}`);
    expect(materialsApi.extractImages).not.toHaveBeenCalled();
  });
  it('intersects assigned-material props with the current server assignment list', async () => {
    vi.mocked(quizApi.getQuiz).mockResolvedValue(quiz([materialId, otherId]) as never);
    render(<MaterialImagePicker quizId="quiz" materialIds={[materialId]} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Use material image' }));
    await screen.findByRole('radio'); expect(materialsApi.listImages).toHaveBeenCalledExactlyOnceWith(materialId);
  });
  it('does not display foreign image metadata returned in an assigned material inventory', async () => {
    const data = inventory(); data.images[0].materialId = otherId;
    vi.mocked(materialsApi.listImages).mockResolvedValue(data);
    render(<MaterialImagePicker quizId="quiz" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Use material image' }));
    await screen.findByText('No extracted images are available yet.'); expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
  it('reports selection pending until the exact saved image hash is available', async () => {
    const onPending = vi.fn(); render(<MaterialImagePicker quizId="quiz" value={{ ...selected, sha256: 'b'.repeat(64) }} onChange={vi.fn()} onSelectionPendingChange={onPending} />);
    await screen.findByRole('radio');
    expect(screen.getByText(/saved image selection is unavailable or has changed/)).toBeInTheDocument();
    await waitFor(() => expect(onPending).toHaveBeenLastCalledWith(true));
  });
  it('restores a selected image and clears the pointer when the option is turned off', async () => {
    const onChange = vi.fn(), onPending = vi.fn();
    render(<MaterialImagePicker quizId="quiz" value={selected} onChange={onChange} onSelectionPendingChange={onPending} />);
    expect(await screen.findByRole('radio')).toHaveAttribute('aria-checked', 'true');
    await waitFor(() => expect(onPending).toHaveBeenLastCalledWith(false));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Use material image' })); expect(onChange).toHaveBeenCalledWith(undefined);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
  it('shows partial extraction and permits explicit extraction of an older uploaded source', async () => {
    vi.mocked(materialsApi.listImages).mockResolvedValue(inventory({ images: [], extraction: { ...inventory().extraction, status: 'partial', warnings: ['Page limit reached.'] } }));
    render(<MaterialImagePicker quizId="quiz" onChange={vi.fn()} />); fireEvent.click(screen.getByRole('checkbox', { name: 'Use material image' }));
    expect(await screen.findByText(/Some images were skipped/)).toHaveTextContent('Page limit reached.');
    fireEvent.click(screen.getByRole('button', { name: 'Extract images from Synthetic diagram' }));
    await screen.findByRole('radio'); expect(materialsApi.extractImages).toHaveBeenCalledExactlyOnceWith(materialId);
  });
  it('labels DOCX embedded images without inventing a PDF page number', async () => {
    const data = inventory(); data.images[0] = { ...data.images[0], sourceKind: 'docx-embedded', pageNumber: undefined, docxImageIndex: 3 };
    vi.mocked(materialsApi.listImages).mockResolvedValue(data);
    render(<MaterialImagePicker quizId="quiz" onChange={vi.fn()} />); fireEvent.click(screen.getByRole('checkbox', { name: 'Use material image' }));
    expect(await screen.findByRole('radio', { name: 'Synthetic diagram: DOCX image 3' })).toBeInTheDocument();
  });
  it('hides provider/private failure details and keeps image generation blocked after an inventory failure', async () => {
    const pending = vi.fn(); vi.mocked(materialsApi.listImages).mockRejectedValue(new Error('/private/source/path secret synthetic-key'));
    render(<MaterialImagePicker quizId="quiz" onChange={vi.fn()} onSelectionPendingChange={pending} />); fireEvent.click(screen.getByRole('checkbox', { name: 'Use material image' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load material images');
    expect(screen.queryByText(/private\/source/)).not.toBeInTheDocument(); await waitFor(() => expect(pending).toHaveBeenLastCalledWith(true));
  });
  it('ignores an inventory arriving after the quiz changes', async () => {
    let resolve: (value: MaterialImageInventory) => void;
    vi.mocked(materialsApi.listImages).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const { rerender } = render(<MaterialImagePicker quizId="quiz-a" value={selected} onChange={vi.fn()} />);
    await waitFor(() => expect(materialsApi.listImages).toHaveBeenCalledOnce());
    vi.mocked(quizApi.getQuiz).mockResolvedValue(quiz([]) as never);
    rerender(<MaterialImagePicker quizId="quiz-b" value={selected} onChange={vi.fn()} />);
    await screen.findByText(/Assign a processed PDF or DOCX/); await act(async () => resolve(inventory()));
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
  it('keeps a selected image blocked if the authenticated image cannot load', async () => {
    const pending = vi.fn(); render(<MaterialImagePicker quizId="quiz" value={selected} onChange={vi.fn()} onSelectionPendingChange={pending} />);
    fireEvent.error(await screen.findByRole('img'));
    await waitFor(() => expect(pending).toHaveBeenLastCalledWith(true)); expect(screen.getByRole('radio')).toBeDisabled();
  });
  it('prevents all selection and extraction mutations when read only', async () => {
    render(<MaterialImagePicker quizId="quiz" value={selected} onChange={vi.fn()} readOnly />);
    expect(await screen.findByRole('radio')).toBeDisabled(); expect(screen.getByRole('checkbox')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Extract images from Synthetic diagram' })).toBeDisabled();
  });
});
