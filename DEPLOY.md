# 把「胡语录」放到网上（GitHub Pages 详细步骤）

这份说明按“只会一点 C++、没用过 Git”的情况写。全程可以在浏览器里点完，不需要写命令。
项目里已经放好了自动部署文件 `.github/workflows/deploy.yml`，你只要把文件传到 GitHub，再打开一个开关。

最终网址大概长这样：

```
https://你的GitHub用户名.github.io/huyulu-blog/
```

如果仓库名叫 `你的GitHub用户名.github.io`，网址就是 `https://你的GitHub用户名.github.io/`，短一点。两种都行。

---

## 第一步：在 GitHub 新建一个空仓库

1. 打开 <https://github.com/>，登录你的账号。
2. 点页面右上角的 **+**，选 **New repository**（新建仓库）。
3. **Repository name**（仓库名）填：`huyulu-blog`。也可以起别的英文名，记住它，后面网址会用到。
4. 选择 **Public**（公开）。GitHub Pages 的免费账号需要公开仓库。
5. 下面的 **Add a README file**、**.gitignore**、**license** 都**不要勾选**，让仓库保持全空。
6. 点绿色的 **Create repository**。

创建好后，页面中间会有一段 “Quick setup” 之类的提示，不用管里面的命令。

## 第二步：把本地整个项目传上去

本地项目在（下面是这台电脑上的路径，只用来帮你找到文件夹；换了电脑以后，直接找到那个 `shiguang-blog` 文件夹就行）：

```
C:\Users\songy.LAPTOP-A5HTVFPQ\Documents\deepseek-harness\default-workspace\shiguang-blog
```

1. 打开这个 `shiguang-blog` 文件夹。
2. 按 `Ctrl + A` 选中里面的**所有文件和文件夹**。应该是这些：
   `.github`、`content`、`dist`、`scripts`、`src`、`package.json`、`README.md`、`site.config.json`、`start.cmd`、`DEPLOY.md`。
3. 在 GitHub 仓库页面点 **Add file** 按钮，再点 **Upload files**。
   （刚建好的空仓库页面上，也可能直接有一个蓝色链接 “uploading an existing file”，点它也行。）
4. 把刚才选中的那些内容**一起拖进浏览器里的上传框**。
5. 等上传列表全部结束。右下角应该能看到几十个文件，不是只有一个文件夹。
6. 页面往下拉，在 **Commit changes** 的输入框里写一句 `第一次上传`，然后点绿色的 **Commit changes**。

> 小提醒
> - 是选中 `shiguang-blog` **里面的内容**拖进去，不要把 `shiguang-blog` 这个文件夹整个拖进去，否则仓库里会多套一层目录，自动部署会找不到东西。
> - `.github` 这个文件夹一定要传。GitHub 上的自动部署规则就在 `.github/workflows/deploy.yml` 里。
> - 浏览器上传适合我们这个项目：目前一共 40 多个文件，最大的 3D 库不到 1 MB。以后如果一次上传超过 100 个文件或者单个文件超过 25 MB，就需要分批传，或者换成下面说的 GitHub Desktop。
> - 上传前要确认 `.preview` 文件夹已经删掉（那是测试用的，不该传到网上）。`dist` 可以传，不碍事；GitHub 会自动重新生成它。

## 第三步：打开 GitHub Pages 开关

1. 在仓库页面上方，点 **Settings**（设置，齿轮图标）。
2. 在左侧栏找到 **Pages** 并点开。
3. 找到 **Build and deployment** 下面的 **Source**（来源）下拉框。
4. 把默认的 `Deploy from a branch` 改成 **GitHub Actions**。

改完就可以，不需要点保存。这一步只是告诉 GitHub：“不要从文件夹里直接找网页，请用我仓库里的自动部署流程。”

## 第四步：运行部署，拿网址

1. 回到仓库顶部的 **Actions**（动作）标签页。
2. 左边列表里应该有一项 **部署博客到 GitHub Pages**。
3. 如果它已经在运行（黄色小圆点在转），等它结束就行。
   如果一次运行都没有，点右边的 **Run workflow** → 保持 `main` → 点绿色的 **Run workflow**。
4. 等待大约 1～3 分钟。运行成功后，这一行最左边会变成**绿色对勾**。
5. 点开这次运行，绿色对勾的任务叫 `deploy`，里面会显示一个可点击的网址。也可以回到 **Settings → Pages**，页面顶部会多出一个 **Visit site** 按钮。

点开网址，应该能看到每次进入时黑底红字闪两秒的「不要恐慌」，然后进入 3D 小星系。右上角再点「离开星系」，就是浅色的简约博客。

最后检查一下网址格式：

- 仓库名不是 `用户名.github.io`：`https://用户名.github.io/仓库名/`
- 仓库名正好是 `用户名.github.io`：`https://用户名.github.io/`

## 第五步：以后怎么更新

以后改了文章、照片、样式，只要让仓库里的文件发生变化，GitHub 就会自动重新部署。三种更新方式，从省事到能改的地方不同：

### 方式 A：在 GitHub 网页上改文字（最快）

适合改一两句话、换一张图。

1. 在仓库里点开 `site.config.json`、`content/pages/about.md` 或者 `src/assets/...` 里想改的文件。
2. 点文件右上角的铅笔图标 **Edit this file**。
3. 改完点 **Commit changes**，写一句说明，再确认。
4. 等 Actions 里新的运行变绿，刷新网站。如果没变化，按 `Ctrl + F5` 强制刷新。

注意：**不要改 `dist/` 里的文件**。`dist/` 是每次部署时自动重新生成的，手工改了也会被覆盖。要改内容就改 `content/`，改样子就改 `src/assets/`。

### 方式 B：用 GitHub Desktop（推荐以后长期用）

1. 搜索并安装 **GitHub Desktop**，打开后用你的 GitHub 账号登录。
2. `File → Clone repository`，选中 `huyulu-blog`，选一个本地文件夹放它。
3. 以后都在这个文件夹里改东西。改完打开 GitHub Desktop：
   - 左边会列出改动了哪些文件；
   - 左下角 **Summary** 写一句比如 `加了一张照片`；
   - 点 **Commit to main**；
   - 再点 **Push origin**。
4. 推送上去后，GitHub 的 Actions 会自动部署，等绿勾、刷新网站即可。

### 方式 C：继续在原来的本地文件夹里改（配合 GitHub 网页上传）

1. 双击 `start.cmd` 预览，或者改完运行 `node scripts/build.mjs` 重新生成 `dist/`。
2. 在 GitHub 仓库页面点 **Add file → Upload files**，把**改过、新增过的源文件**拖进去（同名文件会自动覆盖），点 **Commit changes**。
3. Actions 变绿后刷新网站。

> 关键点：用 GitHub Actions 部署后，真正上线的内容来自仓库根目录的 `content/`、`scripts/`、`src/` 等源文件，不是来自 `dist/`。所以上传更新时，请上传你改过的源文件。

---

## 常见问题

**Actions 里看不到「部署博客到 GitHub Pages」？**
仓库里没有 `.github/workflows/deploy.yml`，或者上传时目录层级不对。在仓库首页查看文件列表，应该有一个 `.github` 文件夹，点进去依次是 `workflows`、`deploy.yml`。如果少了，把本地 `.github` 文件夹重新按第二步拖上去。

**Actions 里出现红色叉号？**
点开失败的那次运行，再点红色步骤，把里面的报错文字复制下来发给我。常见原因是仓库文件没传全或目录多套了一层。

**绿色对勾了，但网址打开是 404？**
先等 2～5 分钟再刷新。还不行的话检查：
- Settings → Pages → Source 是否选的是 **GitHub Actions**；
- 网址里的仓库名和大小写是否和 GitHub 上一致；
- 仓库是不是 **Public**。

**网站打开了，但样式或 3D 没出来？**
按 `Ctrl + F5` 强制刷新一次。如果只有 3D 不动，点页头「离开星系」再「进入星系」试试；你的浏览器或显卡不支持 WebGL 时会显示静态星空兜底。

**以后想绑定自己的域名？**
先在域名服务商那里买好域名，再到 Settings → Pages → Custom domain 里填，按 GitHub 的提示加解析记录即可。这个可以等网站跑起来再弄。

**上传音乐、视频有什么限制？**
GitHub Pages 是静态托管：整个网站建议不超过 1 GB，每月访问流量约 100 GB 软上限，单文件不超过 100 MB（网页上传单文件是 25 MB）。短音频、小视频可以直接放 `content/media/`，但体积大的、要长期“流媒体播放”的内容，最好用外部的音频/视频网址，在 `content/media.json` 里写 `"src": "https://..."`。网站本身没有后端，不提供私有文件鉴权——放在仓库里的媒体文件，知道网址的人都能直接下载。

**如何看自己每次改了什么？**
GitHub 仓库里的 **Commits** 会记录每次改动。改坏了也不用怕，旧版本都在提交历史里；必要时把报错发给我，我帮你看。

---

## 提前说明的两件小事

1. 自动部署时，工作流会把 `SITE_URL` 设成你的 GitHub Pages 真实地址（供 RSS、站点地图和链接元信息使用），不需要你手动改 `site.config.json` 里的 `siteUrl`。本地预览仍然用 `http://127.0.0.1:4321`。
2. 仓库是公开的。不要把密码、密钥之类的东西放进项目文件夹再上传。这个博客目前不需要任何账号或密钥。
