export const DI_SAN_VIET_GAME_TYPE = 'di-san-viet';

export const DI_SAN_VIET_CARD_BACK_IMAGE = '/assets/di-san-viet/MatLung.png';

export const DI_SAN_VIET_WIN_ARTIST_COUNT = 4;
export const DI_SAN_VIET_WIN_APPEAL_POINTS = 11;

export const DI_SAN_VIET_ACTION_IDS = ['secret', 'discard', 'gift', 'competition'] as const;

export const DI_SAN_VIET_ACTION_SET = {
  id: 'di-san-viet-classic-v1',
  name: 'Bộ hành động Di Sản Việt (v1)',
  actions: [
    {
      id: 'secret',
      name: 'Cất Giấu Bảo Vật',
      shortDescription: 'Chọn 1 lá úp xuống, cuối vòng mới lật.',
      cardCount: 1
    },
    {
      id: 'discard',
      name: 'Hóa Thân Về Trời',
      shortDescription: 'Bỏ hẳn 2 lá khỏi vòng hiện tại.',
      cardCount: 2
    },
    {
      id: 'gift',
      name: 'Kính Lễ Tam Bảo',
      shortDescription: 'Đưa 3 lá ngửa: đối thủ lấy 1, bạn lấy 2.',
      cardCount: 3
    },
    {
      id: 'competition',
      name: 'Song Hỷ Lâm Môn',
      shortDescription: 'Chia 4 lá thành 2 cặp: đối thủ chọn 1 cặp.',
      cardCount: 4
    }
  ]
} as const;

export const DI_SAN_VIET_ACTION_SETS = [DI_SAN_VIET_ACTION_SET] as const;

export const DI_SAN_VIET_ARTISTS = [
  {
    id: 'mua-roi-nuoc',
    name: 'Múa Rối Nước',
    points: 2,
    artistImage: '/assets/di-san-viet/MuaRoiNuoc2.png',
    itemType: 'chu-teu',
    itemName: 'Chú Tễu',
    itemImage: '/assets/di-san-viet/ChuTeu2.png',
    itemCount: 2
  },
  {
    id: 'nghe-nhan-dong-ho',
    name: 'Nghệ Nhân Đông Hồ',
    points: 2,
    artistImage: '/assets/di-san-viet/NgheNhanDongHo2.png',
    itemType: 'giay-diep',
    itemName: 'Giấy Điệp',
    itemImage: '/assets/di-san-viet/GiayDiep2.png',
    itemCount: 2
  },
  {
    id: 'nghe-nhan-to-he',
    name: 'Nghệ Nhân Tò He',
    points: 2,
    artistImage: '/assets/di-san-viet/NgheNhanToHe2.png',
    itemType: 'to-he',
    itemName: 'Tò He',
    itemImage: '/assets/di-san-viet/ToHe2.png',
    itemCount: 2
  },
  {
    id: 'lien-chi-quan-ho',
    name: 'Liền Chị Quan Họ',
    points: 3,
    artistImage: '/assets/di-san-viet/LienChiQuanHo3.png',
    itemType: 'non-quai-thao',
    itemName: 'Nón Quai Thao',
    itemImage: '/assets/di-san-viet/NonQuaiThao3.png',
    itemCount: 3
  },
  {
    id: 'don-ca-tai-tu',
    name: 'Đờn Ca Tài Tử',
    points: 3,
    artistImage: '/assets/di-san-viet/DonCaTaiTu3.png',
    itemType: 'dan-kim',
    itemName: 'Đàn Kìm',
    itemImage: '/assets/di-san-viet/DanKim3.png',
    itemCount: 3
  },
  {
    id: 'dao-nuong-ca-tru',
    name: 'Đào Nương Ca Trù',
    points: 4,
    artistImage: '/assets/di-san-viet/DaoNuongCaTru4.png',
    itemType: 'dan-day',
    itemName: 'Đàn Đáy',
    itemImage: '/assets/di-san-viet/DanDay4.png',
    itemCount: 4
  },
  {
    id: 'nha-nhac-cung-dinh',
    name: 'Nhã Nhạc Cung Đình',
    points: 5,
    artistImage: '/assets/di-san-viet/NhaNhacCungDinh5.png',
    itemType: 'dan-ty-ba',
    itemName: 'Đàn Tỳ Bà',
    itemImage: '/assets/di-san-viet/DanTyBa5.png',
    itemCount: 5
  }
] as const;

export const DI_SAN_VIET_ITEM_TYPES = [
  'chu-teu',
  'giay-diep',
  'to-he',
  'non-quai-thao',
  'dan-kim',
  'dan-day',
  'dan-ty-ba'
] as const;
