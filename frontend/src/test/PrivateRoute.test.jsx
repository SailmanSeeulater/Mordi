import { Suspense } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PrivateRoute from "../components/PrivateRoute";
import { useAuth } from "../context/useAuth";

vi.mock("../api/client", () => ({
  default: {
    get: vi.fn(() => Promise.resolve({ data: { verified: false } })),
    post: vi.fn(),
    put: vi.fn(),
  },
}));

vi.mock("../context/useAuth", () => ({
  useAuth: vi.fn(),
}));

function renderApp(at = "/dashboard") {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/login" element={<p>The sign-in page</p>} />
          <Route
            path="/dashboard"
            element={
              <PrivateRoute>
                <p>The dashboard</p>
              </PrivateRoute>
            }
          />
        </Routes>
      </Suspense>
    </MemoryRouter>
  );
}

const session = { login: vi.fn(), logout: vi.fn(), setVerified: vi.fn(), restoring: false };

describe("PrivateRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the page to a signed-in account whose address is confirmed", () => {
    useAuth.mockReturnValue({ ...session, user: { email: "ana@example.com", emailVerified: true } });
    renderApp();
    expect(screen.getByText("The dashboard")).toBeInTheDocument();
  });

  it("shows check-your-email instead of the page until the address is confirmed", async () => {
    useAuth.mockReturnValue({ ...session, user: { email: "ana@example.com", emailVerified: false } });
    renderApp();

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(screen.queryByText("The dashboard")).not.toBeInTheDocument();
  });

  it("lets a session from before verification existed straight through", () => {
    // Stored without the field: every account from then was marked verified.
    useAuth.mockReturnValue({ ...session, user: { email: "old@example.com", name: "Old" } });
    renderApp();
    expect(screen.getByText("The dashboard")).toBeInTheDocument();
  });

  it("lets a guest through: there is no address to confirm", () => {
    useAuth.mockReturnValue({
      ...session,
      user: { email: "guest-1@guest.invalid", guestUntil: "2026-12-21T09:00:00", emailVerified: true },
    });
    renderApp();
    expect(screen.getByText("The dashboard")).toBeInTheDocument();
  });

  it("sends someone who is not signed in to sign in", () => {
    useAuth.mockReturnValue({ ...session, user: null });
    renderApp();
    expect(screen.getByText("The sign-in page")).toBeInTheDocument();
  });

  it("shows nothing while a session is still being restored", () => {
    useAuth.mockReturnValue({ ...session, user: null, restoring: true });
    const { container } = renderApp();
    expect(container).toBeEmptyDOMElement();
  });
});
