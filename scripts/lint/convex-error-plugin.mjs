export default {
  meta: {
    name: 'app-factory',
  },
  rules: {
    'convex-use-convex-error': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Disallow throwing plain Error in Convex functions; use ConvexError so production deployments preserve user-facing messages.',
        },
        schema: [],
      },
      create(context) {
        return {
          ThrowStatement(node) {
            const arg = node.argument
            if (!arg) return
            const isPlainError =
              (arg.type === 'NewExpression' || arg.type === 'CallExpression') &&
              arg.callee?.type === 'Identifier' &&
              arg.callee.name === 'Error'
            if (!isPlainError) return

            context.report({
              node: arg,
              message:
                'Convex の本番デプロイメントは通常の Error のメッセージを "Server Error" に隠蔽します。ユーザー向けエラーは convex/values の ConvexError（throw new ConvexError(...)）を使い、クライアント側では err instanceof ConvexError && typeof err.data === "string" で取り出してください。運用者向けの内部設定エラーを意図的に隠蔽する場合は、明示的なサブクラス（例: class OperatorConfigError extends Error）を投げてください。',
            })
          },
        }
      },
    },
  },
}
