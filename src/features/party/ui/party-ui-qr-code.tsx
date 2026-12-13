import createQrCode from 'qrcode-generator'
import { useMemo } from 'react'
import Svg, { Path, Rect } from 'react-native-svg'

export function PartyUiQrCode({ value }: { value: string }) {
  const qr = useMemo(() => {
    const code = createQrCode(0, 'M')
    code.addData(value)
    code.make()

    const moduleCount = code.getModuleCount()
    let path = ''
    for (let row = 0; row < moduleCount; row += 1) {
      for (let column = 0; column < moduleCount; column += 1) {
        if (code.isDark(row, column)) {
          path += `M${column + 4} ${row + 4}h1v1h-1z`
        }
      }
    }

    return { moduleCount, path }
  }, [value])

  const dimension = qr.moduleCount + 8
  return (
    <Svg
      accessibilityLabel="Party join QR code"
      accessible
      height={232}
      viewBox={`0 0 ${dimension} ${dimension}`}
      width={232}
    >
      <Rect fill="#FFFFFF" height={dimension} width={dimension} x={0} y={0} />
      <Path d={qr.path} fill="#12241C" />
    </Svg>
  )
}
