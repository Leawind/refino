# @refino/ui

Decision Lineage Graph（DLG）的可视化组件库与可嵌入编辑器应用壳，基于 Vue 3 实现；画布提供平面与三维两种视图。

宿主负责提供容器与数据通道；本包只关注界面本身。

## 开发

一条命令拉起 API 与带热更新的开发服务（`/api/*` 代理到 `refino web` 后端，经 `REFINO_WEB_HOST` / `REFINO_WEB_PORT` 对齐实际端口）：

```sh
pnpm dev                        # 仓库根目录：本地 CLI 与 vite 一起启动
pnpm dev -- --root ../proj      # 指定要浏览的图谱所在目录
```

它优先使用 `target/debug/refino`（存在时），所以改前端不需要重编二进制、也不需要重启后端：保存即热更新，界面地址是 http://localhost:5173 。分开启动也可以：

```sh
refino web                       # 终端 1：启动后端
pnpm --filter @refino/ui dev     # 终端 2：启动开发服务
```

构建产物为 `dist/` 下的纯本地静态资源，由 `refino web` 托管：

```sh
pnpm --filter @refino/ui build
```

npm 发布物只包含 `dist/`；Vue、Naive UI、Mermaid 等是构建依赖，不会成为下游安装时的运行时依赖。
