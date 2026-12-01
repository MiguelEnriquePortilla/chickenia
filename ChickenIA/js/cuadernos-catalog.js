'use strict';
// Activity IDs are persisted. Preserve them when updating labels.
const cuadernosCatalog = [
  {
    "code": "rosticero",
    "name": "Rosticero",
    "kind": "production",
    "groups": [
      {
        "title": "Al arrancar",
        "tasks": [
          {
            "id": "1-1",
            "label": "Sacó la primera tanda."
          },
          {
            "id": "1-2",
            "label": "Limpió el frente y dejó lista la barra."
          },
          {
            "id": "1-3",
            "label": "Tapó el producto y cerró el equipo."
          }
        ]
      },
      {
        "title": "Durante el turno",
        "tasks": [
          {
            "id": "2-1",
            "label": "Avisó a Barras si faltó producto o se retrasó una tanda."
          }
        ]
      },
      {
        "title": "Al cerrar el turno",
        "tasks": []
      }
    ],
    "fields": [
      [
        "adicional",
        "Preparación adicional",
        700
      ],
      [
        "listo",
        "Qué quedó listo para vender",
        700
      ],
      [
        "conteo",
        "Hora del conteo",
        700
      ],
      [
        "entrega",
        "Qué quedó listo y qué queda pendiente",
        700
      ],
      [
        "recibe",
        "Recibe",
        100
      ],
      [
        "quedan",
        "Pollos que quedaron",
        30
      ]
    ]
  },
  {
    "code": "cocina",
    "name": "Cocina",
    "kind": "production",
    "groups": [
      {
        "title": "Al arrancar",
        "tasks": [
          {
            "id": "1-1",
            "label": "Revisó la meta y alistó los ingredientes."
          },
          {
            "id": "1-2",
            "label": "Preparó la primera tanda de guisados."
          },
          {
            "id": "1-3",
            "label": "Cantidades según orden de producción."
          }
        ]
      },
      {
        "title": "Durante el turno",
        "tasks": [
          {
            "id": "2-1",
            "label": "Revisó lo que tenía listo y repuso antes de que faltara."
          }
        ]
      },
      {
        "title": "Al cerrar el turno",
        "tasks": [
          {
            "id": "3-1",
            "label": "Dejó lista la comida del equipo."
          },
          {
            "id": "3-2",
            "label": "Dejó listos los pedidos a Rastro y Peregrina."
          },
          {
            "id": "3-3",
            "label": "Ordenó el refri y dejó el área y los trapos limpios."
          }
        ]
      }
    ],
    "fields": [
      [
        "adicional",
        "Preparación o producto adicional",
        700
      ],
      [
        "listo",
        "Qué quedó listo y qué falta preparar",
        700
      ],
      [
        "entrega",
        "Qué quedó listo y qué queda pendiente",
        700
      ],
      [
        "recibe",
        "Recibe",
        100
      ]
    ]
  },
  {
    "code": "freidoras",
    "name": "Freidoras",
    "kind": "production",
    "groups": [
      {
        "title": "Al arrancar",
        "tasks": [
          {
            "id": "1-1",
            "label": "Limpió las freidoras y filtró el aceite."
          },
          {
            "id": "1-2",
            "label": "Revisó la orden y preparó la primera tanda."
          },
          {
            "id": "1-3",
            "label": "Cantidades según orden de producción."
          }
        ]
      },
      {
        "title": "Durante el turno",
        "tasks": [
          {
            "id": "2-1",
            "label": "Preguntó a Barras qué faltaba y repuso a tiempo."
          },
          {
            "id": "2-2",
            "label": "Mantuvo en frío el producto que aún no usaba."
          }
        ]
      },
      {
        "title": "Al cerrar el turno",
        "tasks": [
          {
            "id": "3-1",
            "label": "Entregó el pollo crudo, el CRUJI frito y los vegetales."
          },
          {
            "id": "3-2",
            "label": "Filtró el aceite al cierre y dejó limpia el área."
          }
        ]
      }
    ],
    "fields": [
      [
        "adicional",
        "Preparación o producto adicional",
        700
      ],
      [
        "listo",
        "Qué quedó listo para vender",
        700
      ],
      [
        "entrega",
        "Qué entregó y qué queda pendiente",
        700
      ],
      [
        "recibe",
        "Recibe",
        100
      ]
    ]
  },
  {
    "code": "ventas_barras",
    "name": "Barras / Ventas",
    "kind": "sales",
    "groups": [
      {
        "title": "Al arrancar",
        "tasks": [
          {
            "id": "1-1",
            "label": "Limpió los vidrios y alistó los insertos de la barra."
          },
          {
            "id": "1-2",
            "label": "Recibió el producto y lo acomodó."
          }
        ]
      },
      {
        "title": "Durante el turno",
        "tasks": [
          {
            "id": "2-1",
            "label": "Ofreció la promo, sugirió un extra y mencionó la app."
          },
          {
            "id": "2-2",
            "label": "Revisó que los pedidos salieran completos."
          },
          {
            "id": "2-3",
            "label": "Pidió más producto a tiempo y mantuvo limpia la barra."
          }
        ]
      },
      {
        "title": "Al cerrar el turno",
        "tasks": [
          {
            "id": "3-1",
            "label": "Concentró la venta en una barra desde las 17:00."
          },
          {
            "id": "3-2",
            "label": "Guardó el producto y dejó limpios pisos e insertos."
          }
        ]
      }
    ],
    "fields": [
      [
        "listo",
        "Qué quedó listo para vender",
        700
      ],
      [
        "entrega",
        "Qué quedó listo y qué queda pendiente",
        700
      ],
      [
        "recibe",
        "Recibe",
        100
      ]
    ]
  },
  {
    "code": "caja",
    "name": "Caja",
    "kind": "sales",
    "groups": [
      {
        "title": "Al arrancar",
        "tasks": [
          {
            "id": "1-1",
            "label": "Contó el fondo y revisó que hubiera cambio."
          },
          {
            "id": "1-2",
            "label": "Revisó el celular, la terminal y las baterías."
          },
          {
            "id": "1-3",
            "label": "Limpió su área y revisó la vitrina."
          },
          {
            "id": "1-4",
            "label": "Confirmó con Supervisión la promo de hoy."
          }
        ]
      },
      {
        "title": "Durante el turno",
        "tasks": [
          {
            "id": "2-1",
            "label": "Ofreció la promo y ayudó al cliente a usar la app."
          },
          {
            "id": "2-2",
            "label": "Atendió los pedidos y mantuvo disponible el celular."
          }
        ]
      },
      {
        "title": "Al cerrar el turno",
        "tasks": [
          {
            "id": "3-1",
            "label": "Contó el efectivo y llenó el formato de caja."
          },
          {
            "id": "3-2",
            "label": "Organizó los tickets de la terminal."
          },
          {
            "id": "3-3",
            "label": "Entregó efectivo, formato y tickets a Supervisión."
          }
        ]
      }
    ],
    "fields": [
      [
        "listo",
        "Qué quedó listo para vender",
        700
      ],
      [
        "entrega",
        "Qué entregó y qué queda pendiente",
        700
      ],
      [
        "recibe",
        "Recibe",
        100
      ]
    ]
  },
  {
    "code": "rastro",
    "name": "Rastro / Apertura",
    "kind": "order",
    "groups": [
      {
        "title": "Al arrancar",
        "tasks": [
          {
            "id": "1-1",
            "label": "Revisó la calidad del pollo y los vegetales."
          },
          {
            "id": "1-2",
            "label": "Abrió y despejó el paso. Acomodó mesas, toldos y lonas."
          },
          {
            "id": "1-3",
            "label": "Preparó y cargó lo que indica la orden."
          }
        ]
      },
      {
        "title": "Durante el turno",
        "tasks": [
          {
            "id": "2-1",
            "label": "Mantuvo el producto frío y separado de los químicos."
          }
        ]
      },
      {
        "title": "Al cerrar el turno",
        "tasks": [
          {
            "id": "3-1",
            "label": "Limpió la cámara, el rastro y el transporte."
          },
          {
            "id": "3-2",
            "label": "Dejó listo lo de mañana y solicitó autorización para salir."
          }
        ]
      }
    ],
    "fields": [
      [
        "entrega",
        "Observaciones de la entrega",
        700
      ],
      [
        "recibe",
        "Quién recibió",
        100
      ],
      [
        "entraron",
        "Entraron",
        700
      ],
      [
        "salieron",
        "Salieron",
        700
      ],
      [
        "quedaron",
        "Quedaron",
        700
      ],
      [
        "pendiente",
        "Qué queda pendiente",
        700
      ]
    ]
  },
  {
    "code": "trastes",
    "name": "Área de Limpieza",
    "kind": "cleaning",
    "groups": [
      {
        "title": "Al arrancar",
        "tasks": [
          {
            "id": "1-1",
            "label": "Alistó el espacio y revisó que hubiera jabón y cloro."
          },
          {
            "id": "1-2",
            "label": "Recibió los trastes y empezó por lo más urgente."
          }
        ]
      },
      {
        "title": "Durante el turno",
        "tasks": [
          {
            "id": "2-1",
            "label": "Lavó insertos, charolas, ollas y utensilios."
          },
          {
            "id": "2-2",
            "label": "Limpió la tarja, los pisos y los refrigeradores asignados."
          },
          {
            "id": "2-3",
            "label": "Repuso los utensilios antes de que faltaran."
          }
        ]
      },
      {
        "title": "Al cerrar el turno",
        "tasks": [
          {
            "id": "3-1",
            "label": "Acomodó los trastes limpios y dejó limpia su área."
          },
          {
            "id": "3-2",
            "label": "Avisó si encontró algo dañado."
          }
        ]
      }
    ],
    "fields": [
      [
        "entrega",
        "Pendientes o daños al entregar",
        700
      ],
      [
        "recibe",
        "Recibe",
        100
      ]
    ]
  },
  {
    "code": "ayudante_general",
    "name": "Ayudante General",
    "kind": "support",
    "groups": [
      {
        "title": "Al arrancar",
        "tasks": [
          {
            "id": "1-1",
            "label": "Confirmó con su jefa qué hacer primero."
          },
          {
            "id": "1-2",
            "label": "Alistó el área donde iba a ayudar."
          },
          {
            "id": "1-3",
            "label": "Apoyó en la preparación y dejó listo el lavado."
          }
        ]
      },
      {
        "title": "Durante el turno",
        "tasks": [
          {
            "id": "2-1",
            "label": "Lavó y devolvió los trastes y mantuvo limpia el área."
          },
          {
            "id": "2-2",
            "label": "Avisó si faltaba algo e hizo las compras autorizadas."
          }
        ]
      },
      {
        "title": "Al cerrar el turno",
        "tasks": [
          {
            "id": "3-1",
            "label": "Devolvió los trastes limpios y repuso lo que usó."
          },
          {
            "id": "3-2",
            "label": "Dejó limpias las áreas donde trabajó."
          }
        ]
      }
    ],
    "fields": [
      [
        "entrega",
        "Qué entregó y qué queda pendiente",
        700
      ],
      [
        "recibe",
        "Recibe",
        100
      ]
    ]
  },
  {
    "code": "supervision",
    "name": "Supervisión",
    "kind": "supervision",
    "groups": [
      {
        "title": "Al arrancar",
        "tasks": [
          {
            "id": "1-1",
            "label": "Revisé pendientes, asistencia y uniforme."
          },
          {
            "id": "1-2",
            "label": "Recibí de Rastro y verifiqué cantidad y calidad."
          },
          {
            "id": "1-3",
            "label": "Hice la reunión de 2 minutos y confirmé las metas."
          }
        ]
      },
      {
        "title": "Durante el turno",
        "tasks": [
          {
            "id": "2-1",
            "label": "Revisé abasto, calidad y cuadernos de las áreas."
          },
          {
            "id": "2-2",
            "label": "Coordiné la entrega de las 17:00 y autoricé salidas."
          }
        ]
      },
      {
        "title": "Al cerrar el turno",
        "tasks": [
          {
            "id": "3-1",
            "label": "Avisé a Dirección qué queda pendiente."
          },
          {
            "id": "3-2",
            "label": "Dejé listo lo necesario para mañana."
          }
        ]
      }
    ],
    "fields": [
      [
        "seguimiento",
        "Qué pasó, a qué hora, quién atendió y cómo se resolvió",
        700
      ],
      [
        "entrega",
        "Pendiente, responsable y hora acordada",
        700
      ]
    ]
  }
];
if (typeof module !== 'undefined') module.exports = cuadernosCatalog;
