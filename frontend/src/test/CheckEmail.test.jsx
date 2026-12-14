import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CheckEmail from "../components/CheckEmail";
import client from "../api/client";
import { useAuth } from "../context/useAuth";

vi.mock("../api/client", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}));

vi.mock("../context/useAuth", () => ({
  useAuth: vi.fn(),
}));

const waiting = { data: { email: "ana@exmaple.com", verified: false } };

function renderPage() {
  return render(
    <MemoryRouter>
      <CheckEmail />
    </MemoryRouter>
  );
}

describe("CheckEmail", () => {
  const login = vi.fn();
  const logout = vi.fn();
  const setVerified = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    useAuth.mockReturnValue({
      user: { email: "ana@exmaple.com", name: "Ana", emailVerified: false },
      login,
      logout,
      setVerified,
    });
    client.get.mockResolvedValue(waiting);
  });

  it("says where the link went and how long it works", async () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.getByText("ana@exmaple.com")).toBeInTheDocument();
    expect(screen.getByText(/24 hours/)).toBeInTheDocument();
    await waitFor(() => expect(client.get).toHaveBeenCalledWith("/api/account/verification"));
    expect(setVerified).not.toHaveBeenCalled();
  });

  it("lets the person in when the server says the address is already confirmed", async () => {
    client.get.mockResolvedValue({ data: { email: "ana@exmaple.com", verified: true } });

    renderPage();

    await waitFor(() => expect(setVerified).toHaveBeenCalledWith(true));
  });

  it("asks again when the page comes back into view, which is when the link has just been opened elsewhere", async () => {
    renderPage();
    await waitFor(() => expect(client.get).toHaveBeenCalledTimes(1));

    client.get.mockResolvedValue({ data: { email: "ana@exmaple.com", verified: true } });
    fireEvent(window, new Event("focus"));

    await waitFor(() => expect(setVerified).toHaveBeenCalledWith(true));
    expect(client.get).toHaveBeenCalledTimes(2);
  });

  it("sends the email again and says so", async () => {
    client.post.mockResolvedValueOnce({ status: 204 });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Send it again" }));

    expect(await screen.findByRole("status")).toHaveTextContent(/^Sent\./);
    expect(client.post).toHaveBeenCalledWith("/api/account/verification/resend");
  });

  it("shows the server's own words when it is asked too soon or too often", async () => {
    client.post.mockRejectedValueOnce({
      response: { status: 429, data: { error: "We just sent one. Give it a minute to arrive, then try again." } },
    });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Send it again" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We just sent one. Give it a minute to arrive");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("blames the connection when the resend never arrives", async () => {
    client.post.mockRejectedValueOnce(new Error("offline"));
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Send it again" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/connection/);
  });

  it("corrects a mistyped address: the new session is kept and the link goes to the new address", async () => {
    client.put.mockResolvedValueOnce({
      data: { token: "new-jwt", email: "ana@example.com", name: "Ana", guestUntil: null, emailVerified: false },
    });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Use a different address" }));
    fireEvent.change(screen.getByLabelText("The right address"), { target: { value: "ana@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send the link there" }));

    await waitFor(() => {
      expect(client.put).toHaveBeenCalledWith("/api/account/verification/email", { email: "ana@example.com" });
    });
    expect(login).toHaveBeenCalledWith(
      { email: "ana@example.com", name: "Ana", guestUntil: null, emailVerified: false },
      "new-jwt",
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Sent to ana@example.com");
    // Back to the first view, with the form put away.
    expect(screen.getByRole("button", { name: "Send it again" })).toBeInTheDocument();
  });

  it("says so when the corrected address already has an account, and changes nothing", async () => {
    client.put.mockRejectedValueOnce({ response: { status: 409, data: { error: "Email already registered" } } });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Use a different address" }));
    fireEvent.change(screen.getByLabelText("The right address"), { target: { value: "taken@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send the link there" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/already an account/);
    expect(login).not.toHaveBeenCalled();
    expect(screen.getByLabelText("The right address")).toHaveValue("taken@example.com");
  });

  it("can put the address form away without changing anything", () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Use a different address" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep ana@exmaple.com" }));

    expect(screen.queryByLabelText("The right address")).not.toBeInTheDocument();
    expect(client.put).not.toHaveBeenCalled();
  });

  it("Continue checks with the server and says when the address is still unconfirmed", async () => {
    renderPage();
    await waitFor(() => expect(client.get).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Not confirmed yet/);
    expect(setVerified).not.toHaveBeenCalled();
  });

  it("signs out", () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(logout).toHaveBeenCalled();
  });
});
