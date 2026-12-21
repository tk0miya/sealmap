import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { secureHeaders } from "hono/secure-headers";
import type { AppEnv } from "./env";
import { finishLogin, loadUser, logout, startLogin } from "./lib/auth";
import { adminRoutes } from "./routes/admin";
import { meRoutes } from "./routes/me";
import { publicRoutes } from "./routes/public";
import { Layout } from "./views/layout";

const app = new Hono<AppEnv>();

app.use(secureHeaders({ crossOriginEmbedderPolicy: false, crossOriginResourcePolicy: false }));
// フォーム送信は同じオリジンからのものだけ受け付ける
app.use(csrf());
app.use(loadUser);

app.get("/auth/login", (c) => startLogin(c));
app.get("/auth/callback", (c) => finishLogin(c));
app.post("/auth/logout", async (c) => {
  await logout(c);
  return c.redirect("/");
});

app.route("/", publicRoutes);
app.route("/", meRoutes);
app.route("/", adminRoutes);

app.notFound((c) =>
  c.html(
    <Layout title="ページが見つかりません" user={c.get("user") ?? null}>
      <section class="card">
        <h1>ページが見つかりません</h1>
        <p>
          <a href="/">トップへ戻る</a>
        </p>
      </section>
    </Layout>,
    404,
  ),
);

export default app;
