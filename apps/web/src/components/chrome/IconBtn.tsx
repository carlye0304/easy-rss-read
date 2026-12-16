import type { ReactElement, ReactNode } from 'react'

export interface IconBtnProps {
  readonly label: string
  readonly onPress: () => void
  readonly pressed?: boolean
  readonly keycap?: string
  readonly className?: string
  readonly disabled?: boolean
  readonly children: ReactNode
}

// 纯图标按钮：可见层只有字形，名称只进 aria-label 与悬停键帽提示
export function IconBtn({
  label,
  onPress,
  pressed,
  keycap,
  className,
  disabled,
  children,
}: IconBtnProps): ReactElement {
  const tip = keycap ? `${label}  ${keycap}` : label
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={tip}
      className={className}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  )
}
