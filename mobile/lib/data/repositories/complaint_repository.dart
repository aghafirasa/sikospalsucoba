import 'dart:typed_data';

import 'package:image_picker/image_picker.dart';

import '../../domain/models/record.dart';
import '../services/api_service.dart';

class ComplaintRepository {
  const ComplaintRepository(this._api);
  final ApiService _api;
  Future<List<RecordData>> list() => _api.list('/complaints');
  Future<RecordData> get(int id) => _api.object('/complaints/$id');
  Future<Uint8List> photo(int id) => _api.bytes('/complaints/$id/photo');
  Future<void> save({
    required int booking,
    required String category,
    required String description,
    int? id,
    XFile? file,
  }) => _api.upload(
    id == null ? 'POST' : 'PATCH',
    id == null ? '/complaints' : '/complaints/$id',
    {
      'booking_id': '$booking',
      'category': category,
      'description': description,
    },
    file,
  );
  Future<void> delete(int id) async =>
      _api.request('DELETE', '/complaints/$id');
  Future<void> action(int id, bool confirm) async =>
      _api.request('POST', '/complaints/$id/${confirm ? 'confirm' : 'reopen'}');
}
