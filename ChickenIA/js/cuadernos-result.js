'use strict';
function cuadernosResultText(spec,goal,result) {
    if (!result) return 'Pendiente de captura.';
    if (['cleaning','support'].includes(spec.kind)) {
      const label = result.status === 'ready' ? (result.at <= goal.due ? 'Listo a tiempo' : 'Listo después de la hora acordada') : 'Pendiente';
      return label+' · '+result.at+(result.note?' · '+result.note:'');
    }
    const amount = value => goal.unit === 'MXN'
      ? new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(value)
      : value+' '+goal.unit;
    const summary = amount(result.quantity)+' a las '+result.at+'. ';
    if (result.quantity < goal.quantity) {
      const action = ['sales','supervision'].includes(spec.kind) ? 'vender' : spec.kind === 'order' ? 'entregar' : 'producir';
      return summary+'Faltaron '+amount(Number((goal.quantity-result.quantity).toFixed(2)))+' por '+action+' al corte.';
    }
    const time = result.completedAt || result.at;
    if (time <= goal.due) return summary+'Meta cumplida a tiempo.';
    if (result.completedAt || spec.kind === 'order') return summary+'Meta completada después de la hora acordada.';
    return summary+'Meta alcanzada al corte. Falta la hora exacta para saber si se cumplió a tiempo.';
  }
