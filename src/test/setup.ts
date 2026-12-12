import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// Mock WebSocket pour les tests
globalThis.WebSocket = vi.fn().mockImplementation(() => ({
	addEventListener: vi.fn(),
	removeEventListener: vi.fn(),
	send: vi.fn(),
	close: vi.fn(),
})) as unknown as typeof WebSocket;
