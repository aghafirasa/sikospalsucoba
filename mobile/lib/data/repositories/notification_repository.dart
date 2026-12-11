import '../../domain/models/record.dart';
import '../services/api_service.dart';

class NotificationRepository {
  const NotificationRepository(this._api);
  final ApiService _api;
  Future<List<RecordData>> inbox() => _api.list('/notifications');
  Future<void> read(int id) async =>
      _api.request('PATCH', '/notifications/$id/read');
}
