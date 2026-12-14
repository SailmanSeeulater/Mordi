import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Login from "../pages/Login";
import client from "../api/client";
import { useAuth } from "../context/useAuth";

// --- Mocks ---------------------------------------------------------------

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

// --- Helpers ---------------------------------------------------------------

function renderLogin() {
  return render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>
  );
}

function fillAndSubmit({ email = "user@example.com", password = "correcthorse" } = {}) {
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: email },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
}

// --- Tests ---------------------------------------------------------------

describe("Login", () => {
  const mockLogin = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    useAuth.mockReturnValue({ login: mockLogin });
  });

  it("renders email, password fields, and submit button", () => {
    renderLogin();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument();
  });

  it("renders a link to the register page", () => {
    renderLogin();
    const link = screen.getByRole("link", { name: /create an account/i });
    expect(link).toHaveAttribute("href", "/register");
  });

  it("links to the password reset page", () => {
    renderLogin();
    expect(screen.getByRole("link", { name: /forgot your password/i })).toHaveAttribute(
      "href",
      "/forgot-password"
    );
  });

  it("shows a notice handed over by the reset page, and none otherwise", () => {
    renderLogin();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    render(
      <MemoryRouter
        initialEntries={[{ pathname: "/login", state: { notice: "Your password has been changed." } }]}
      >
        <Login />
      </MemoryRouter>
    );
    expect(screen.getByRole("status")).toHaveTextContent("Your password has been changed.");
  });

  it("updates input values as the user types", () => {
    renderLogin();
    const emailInput = screen.getByLabelText("Email");
    const passwordInput = screen.getByLabelText("Password");

    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "hunter2" } });

    expect(emailInput).toHaveValue("test@example.com");
    expect(passwordInput).toHaveValue("hunter2");
  });

  it("submits credentials, calls login(), and navigates to /dashboard on success", async () => {
    client.post.mockResolvedValueOnce({
      data: { email: "user@example.com", name: "Test User", token: "fake-jwt" },
    });

    renderLogin();
    fillAndSubmit();

    await waitFor(() => {
      expect(client.post).toHaveBeenCalledWith("/api/auth/login", {
        email: "user@example.com",
        password: "correcthorse",
      });
    });

    expect(mockLogin).toHaveBeenCalledWith(
      { email: "user@example.com", name: "Test User", guestUntil: null, emailVerified: true },
      "fake-jwt"
    );
    expect(mockNavigate).toHaveBeenCalledWith("/dashboard", { replace: true });
  });

  it("signs in an account whose address is not confirmed yet, and keeps that fact", async () => {
    // It has to get in this far to ask for the link again; what it finds on
    // every signed-in page is "check your email" (see PrivateRoute).
    client.post.mockResolvedValueOnce({
      data: { email: "user@example.com", name: "Test User", token: "fake-jwt", emailVerified: false },
    });

    renderLogin();
    fillAndSubmit();

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith(
        { email: "user@example.com", name: "Test User", guestUntil: null, emailVerified: false },
        "fake-jwt"
      );
    });
  });

  it("goes back to the invite that sent them to sign in", async () => {
    client.post.mockResolvedValueOnce({
      data: { email: "user@example.com", name: "Test User", token: "fake-jwt" },
    });

    render(
      <MemoryRouter
        initialEntries={[{ pathname: "/login", state: { from: { pathname: "/join", search: "", hash: "#code123" } } }]}
      >
        <Login />
      </MemoryRouter>
    );
    fillAndSubmit();

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/join#code123", { replace: true });
    });
  });

  it("shows a generic error message on failed login, without leaking backend detail", async () => {
    client.post.mockRejectedValueOnce({
      response: { status: 401, data: { message: "User not found" } },
    });

    renderLogin();
    fillAndSubmit({ email: "nouser@example.com", password: "wrongpass" });

    const errorMsg = await screen.findByText("That email and password don’t match. Check both and try again.");
    expect(errorMsg).toBeInTheDocument();

    // Ensure backend-provided detail never reaches the DOM.
    expect(screen.queryByText(/user not found/i)).not.toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it("shows the same generic error for wrong password as for nonexistent user (anti-enumeration)", async () => {
    client.post.mockRejectedValueOnce({
      response: { status: 401, data: { message: "Invalid credentials" } },
    });

    renderLogin();
    fillAndSubmit({ email: "realuser@example.com", password: "wrongpass" });

    const errorMsg = await screen.findByText("That email and password don’t match. Check both and try again.");
    expect(errorMsg).toBeInTheDocument();
  });

  it("says to wait when the rate limit answers, not that the password is wrong", async () => {
    client.post.mockRejectedValueOnce({ response: { status: 429 } });

    renderLogin();
    fillAndSubmit();

    expect(await screen.findByText("Too many tries. Wait a minute, then try again.")).toBeInTheDocument();
    expect(screen.queryByText(/don’t match/)).not.toBeInTheDocument();
  });

  it("blames the connection, not the password, when the server can't be reached", async () => {
    for (const failure of [{ response: { status: 502 } }, { message: "Network Error" }]) {
      client.post.mockRejectedValueOnce(failure);
      const view = renderLogin();
      fillAndSubmit();

      expect(
        await screen.findByText("Couldn’t sign in just now. Check your connection and try again in a moment."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/don’t match/)).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it("clears a previous error on a new submit attempt", async () => {
    client.post.mockRejectedValueOnce({ response: { status: 401 } });

    renderLogin();
    fillAndSubmit({ password: "wrong" });
    await screen.findByText("That email and password don’t match. Check both and try again.");

    client.post.mockResolvedValueOnce({
      data: { email: "user@example.com", name: "Test User", token: "fake-jwt" },
    });
    fillAndSubmit({ password: "correcthorse" });

    await waitFor(() => {
      expect(screen.queryByText("That email and password don’t match. Check both and try again.")).not.toBeInTheDocument();
    });
  });

  it("disables the submit button while the request is in flight", async () => {
    let resolveRequest;
    client.post.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRequest = resolve;
      })
    );

    renderLogin();
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correcthorse" },
    });

    const button = screen.getByRole("button", { name: /sign in/i });
    fireEvent.click(button);

    expect(button).toBeDisabled();

    resolveRequest({
      data: { email: "user@example.com", name: "Test User", token: "fake-jwt" },
    });
    await waitFor(() => expect(button).not.toBeDisabled());
  });
});