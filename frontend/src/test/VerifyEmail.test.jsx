import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import VerifyEmail from "../pages/VerifyEmail";
import client from "../api/client";
import { useAuth } from "../context/useAuth";

vi.mock("../api/client", () => ({
  default: {
    post: vi.fn(),
  },
}));

vi.mock("../context/useAuth", () => ({
  useAuth: vi.fn(),
}));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// The page remembers which links it has spent, so each test opens its own.
let serial = 0;
function freshToken() {
  serial += 1;
  return "Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4Zm9vYmFy" + String(serial).padStart(3, "0");
}

function renderAt(hash, { strict = false } = {}) {
  const page = (
    <MemoryRouter initialEntries={[{ pathname: "/verify-email", hash }]}>
      <VerifyEmail />
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{page}</StrictMode> : page);
}

describe("VerifyEmail", () => {
  const setVerified = vi.fn();
  const signedOut = { user: null, restoring: false, setVerified };
  const waiting = {
    user: { email: "ana@example.com", name: "Ana", emailVerified: false },
    restoring: false,
    setVerified,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useAuth.mockReturnValue(signedOut);
  });

  it("sends the token from the link, in the body and nowhere else", async () => {
    const token = freshToken();
    client.post.mockResolvedValueOnce({ data: { email: "ana@example.com" } });

    renderAt("#" + token);

    await waitFor(() => expect(client.post).toHaveBeenCalledWith("/api/auth/verify", { token }));
  });

  it("lets the person straight in when this browser is signed in to the account", async () => {
    useAuth.mockReturnValue(waiting);
    client.post.mockResolvedValueOnce({ data: { email: "ana@example.com" } });

    renderAt("#" + freshToken());

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/dashboard", { replace: true }));
    expect(setVerified).toHaveBeenCalledWith(true);
  });

  it("sends a signed-out browser to sign in, with the good news", async () => {
    client.post.mockResolvedValueOnce({ data: { email: "ana@example.com" } });

    renderAt("#" + freshToken());

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/login", {
        replace: true,
        state: { notice: expect.stringMatching(/confirmed/i) },
      });
    });
    // The link confirms an address; it does not sign anyone in.
    expect(setVerified).not.toHaveBeenCalled();
  });

  it("does not touch a different account that happens to be signed in here", async () => {
    useAuth.mockReturnValue({
      user: { email: "someone-else@example.com", name: "Else", emailVerified: true },
      restoring: false,
      setVerified,
    });
    client.post.mockResolvedValueOnce({ data: { email: "ana@example.com" } });

    renderAt("#" + freshToken());

    expect(await screen.findByRole("heading", { name: /confirmed/i })).toBeInTheDocument();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(setVerified).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("waits for a session still being restored before deciding where to go", async () => {
    useAuth.mockReturnValue({ user: null, restoring: true, setVerified });
    client.post.mockResolvedValueOnce({ data: { email: "ana@example.com" } });

    const { rerender } = renderAt("#" + freshToken());
    await screen.findByText(/Confirmed/);
    expect(mockNavigate).not.toHaveBeenCalled();

    useAuth.mockReturnValue(waiting);
    rerender(
      <MemoryRouter>
        <VerifyEmail />
      </MemoryRouter>
    );
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/dashboard", { replace: true }));
  });

  it("spends the link once even when React mounts the page twice", async () => {
    client.post.mockResolvedValue({ data: { email: "ana@example.com" } });

    renderAt("#" + freshToken(), { strict: true });

    await waitFor(() => expect(mockNavigate).toHaveBeenCalled());
    expect(client.post).toHaveBeenCalledTimes(1);
  });

  it("without a token says the link has expired, and asks nothing of the server", () => {
    renderAt("");

    expect(screen.getByRole("heading", { name: /expired/i })).toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();
  });

  it("treats a malformed fragment the same as none", () => {
    renderAt("#not a token");

    expect(screen.getByRole("heading", { name: /expired/i })).toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();
  });

  it("an expired, used or unknown link offers a signed-out person the way to a new one", async () => {
    client.post.mockRejectedValueOnce({ response: { status: 410, data: { error: "gone" } } });

    renderAt("#" + freshToken());

    expect(await screen.findByRole("heading", { name: /expired/i })).toBeInTheDocument();
    expect(screen.getByText(/work once, for 24 hours/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign in to get a new link/i })).toHaveAttribute("href", "/login");
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(setVerified).not.toHaveBeenCalled();
  });

  it("an expired link sends a new one on the spot when this browser is signed in and still waiting", async () => {
    useAuth.mockReturnValue(waiting);
    client.post.mockRejectedValueOnce({ response: { status: 410 } });

    renderAt("#" + freshToken());

    fireEvent.click(await screen.findByRole("button", { name: "Send a new link" }));

    expect(await screen.findByRole("status")).toHaveTextContent(/^Sent\./);
    expect(client.post).toHaveBeenLastCalledWith("/api/account/verification/resend");
  });

  it("a link opened a second time, after it already worked, just points back to the app", async () => {
    useAuth.mockReturnValue({
      user: { email: "ana@example.com", name: "Ana", emailVerified: true },
      restoring: false,
      setVerified,
    });
    client.post.mockRejectedValueOnce({ response: { status: 410 } });

    renderAt("#" + freshToken());

    expect(await screen.findByRole("link", { name: "Continue to Mordi" })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("heading", { name: /already confirmed/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /expired/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send a new link" })).not.toBeInTheDocument();
  });

  it("does not call a link dead when the server could not be reached, and tries it again", async () => {
    const token = freshToken();
    client.post.mockRejectedValueOnce(new Error("offline"));

    renderAt("#" + token);

    expect(await screen.findByRole("heading", { name: /couldn’t confirm/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /expired/i })).not.toBeInTheDocument();

    client.post.mockResolvedValueOnce({ data: { email: "ana@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/login", expect.anything()));
    expect(client.post).toHaveBeenCalledTimes(2);
    expect(client.post).toHaveBeenLastCalledWith("/api/auth/verify", { token });
  });
});
