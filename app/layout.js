export const metadata = {
  title: "SEO技术",
  description: "贴入店铺网址，一键完成竞品对比与 SEO 诊断",
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
