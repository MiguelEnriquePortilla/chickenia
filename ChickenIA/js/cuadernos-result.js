'use strict';
function cuadernosResultText(spec,goal,result) {
    if (!result) return 'Pendiente de captura.';
    if (['cleaning','support'].includes(spec.kind)) {
      const label = result.status === 'ready' ? (result.at <= goal.due ? 'Listo a tiempo' : 'Listo después de la hora acordada') : 'Pendiente';
      return label+' · '+result.at+(result.note?' · '+result.note:'');
    }
    const summary = result.quantity+' '+goal.unit+' a las '+result.at+'. ';
    if (result.quantity < goal.quantity) {
      const action = spec.kind === 'sales' ? 'vender' : spec.kind === 'order' ? 'entregar' : 'producir';
      return summary+'Faltaron '+Number((goal.quantity-result.quantity).toFixed(2))+' por '+action+' al corte.';
    }
    const time = result.completedAt || result.at;
    if (time <= goal.due) return summary+'Meta cumplida a tiempo.';
    if (result.completedAt || spec.kind === 'order') return summary+'Meta completada después de la hora acordada.';
    return summary+'Meta alcanzada al corte. Falta la hora exacta para saber si se cumplió a tiempo.';
  }
