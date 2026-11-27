# mermaid 流程图渲染测试

**26. 如图**

```mermaid
graph LR
    A[2x-3] -->|减去| B[3x+5]
    B --> M
```

纵向流程图：

```mermaid
flowchart TD
    S([开始]) --> C{判断}
    C -->|是| Y[执行]
    C -->|否| N[跳过]
```
